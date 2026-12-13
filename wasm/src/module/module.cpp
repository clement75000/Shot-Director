// Shot Director standalone WASM module (MSFS 2020 SDK; runs in MSFS 2020 and 2024).
//
// - Reads the aircraft and the camera through SimConnect: once a second while idle, on every
//   simulator frame while a take plays (no per-frame cost otherwise).
// - Places the camera with SimConnect_CameraSetRelative6DOF on each frame of a 6DOF shot, and
//   writes the simulator's views for view shots and to give the view back.
// - Talks to the toolbar panel over the CommBus (SD_CMD in; SD_REPLY, SD_STATUS out), and to
//   external apps (Remote Cockpit) through two client data areas with the same JSON protocol:
//   "ShotDirector.Command" (written by the app) and "ShotDirector.Status" (written here).
// - Logs to the DevMode console and to shot-director.log in the package's work folder.
//
// Phase-0 spike code (docs/spikes.md S1-S3, S7): kept small on purpose; the logic lives in
// src/core and is tested natively.
#include <MSFS/MSFS.h>
#include <MSFS/MSFS_CommBus.h>
#include <MSFS/MSFS_WindowsTypes.h>  // DWORD, HANDLE…: before SimConnect.h
#include <SimConnect.h>

#include <cstdarg>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "../core/controller.h"
#include "../core/director.h"

namespace {

using namespace sd;

constexpr const char* kCommandEvent = "SD_CMD";
constexpr const char* kReplyEvent = "SD_REPLY";
constexpr const char* kStatusEvent = "SD_STATUS";
constexpr const char* kCommandArea = "ShotDirector.Command";
constexpr const char* kStatusArea = "ShotDirector.Status";
constexpr DWORD kAreaSize = 8192;  // SimConnect's client data limit
constexpr double kFeetToMetres = 0.3048;

enum DataDefinition : SIMCONNECT_DATA_DEFINITION_ID {
    DEF_FRAME = 1,
    DEF_TITLE,
    DEF_CAMERA_WRITE,
    CDD_AREA,
};
enum Request : SIMCONNECT_DATA_REQUEST_ID { REQ_FRAME = 1, REQ_TITLE, REQ_COMMAND_AREA };
enum Event : SIMCONNECT_CLIENT_EVENT_ID { EVT_FRAME = 1, EVT_SIM_START, EVT_SIM_STOP };
enum ClientData : SIMCONNECT_CLIENT_DATA_ID { CD_COMMAND = 1, CD_STATUS };

#pragma pack(push, 1)
struct FrameData {
    double latitude;
    double longitude;
    double altitude;
    double altitudeAboveGround;
    double heading;
    double groundSpeedKt;
    double simTime;
    double onGround;
    double cameraState;
    double viewType;
    double viewIndex;
    double wingspanFt;
};
struct TitleData {
    char title[256];
};
struct CameraWrite {
    double state;
    double viewType;
    double viewIndex;
};
#pragma pack(pop)

FILE* g_logFile = nullptr;

/** Length of a string in a fixed buffer that may lack its NUL (strnlen is POSIX, not C++). */
size_t boundedLength(const char* text, size_t max) {
    size_t n = 0;
    while (n < max && text[n] != '\0') ++n;
    return n;
}

void logLine(const char* level, const char* fmt, ...) {
    char msg[512];
    va_list args;
    va_start(args, fmt);
    std::vsnprintf(msg, sizeof msg, fmt, args);
    va_end(args);
    std::printf("[Shot Director] %s %s\n", level, msg);
    if (g_logFile) {
        std::fprintf(g_logFile, "%s %s\n", level, msg);
        std::fflush(g_logFile);
    }
}

/** The package's work folder (its path differs between the simulators): the first writable one. */
std::string findWorkDir() {
    static const char* kCandidates[] = {"\\work\\", "/work/", "work/"};
    for (const char* dir : kCandidates) {
        const std::string probe = std::string(dir) + ".probe";
        if (FILE* f = std::fopen(probe.c_str(), "wb")) {
            std::fclose(f);
            std::remove(probe.c_str());
            return dir;
        }
    }
    return "";
}

struct Module {
    HANDLE sim = 0;  // an integer in the MSFS WASM headers, not a pointer
    Director director;
    Controller controller{director};
    Context context;
    bool perFrame = false;
    double lastStatusWall = -1;
    std::string lastStatus;
    std::vector<SimCommand> commands;
    unsigned long frames = 0;
    // Camera log: each view written and each change of the view read, on the module's clock, to
    // see what the simulator shows during a cut (a mode change shows another view first).
    CameraReading loggedCamera{-1, -1, -1};

    void init() {
        const std::string work = findWorkDir();
        if (!work.empty()) {
            g_logFile = std::fopen((work + "shot-director.log").c_str(), "w");
        }
        logLine("INFO", "Shot Director %s starting (work folder '%s')", SD_VERSION, work.c_str());
        openSimConnect();
        if (fsCommBusRegister(kCommandEvent, &Module::onCommBusThunk, this)) {
            logLine("INFO", "CommBus: listening on %s", kCommandEvent);
        } else {
            logLine("ERROR", "CommBus: fsCommBusRegister(%s) failed: the panel will not work", kCommandEvent);
        }
    }

    void shutdown() {
        fsCommBusUnregister(kCommandEvent, &Module::onCommBusThunk);
        if (sim) SimConnect_Close(sim);
        sim = 0;
        logLine("INFO", "Shot Director stopped after %lu frames", frames);
        if (g_logFile) std::fclose(g_logFile);
        g_logFile = nullptr;
    }

    void check(HRESULT hr, const char* what) {
        if (FAILED(hr)) logLine("ERROR", "%s failed (0x%08lx)", what, static_cast<unsigned long>(hr));
    }

    void openSimConnect() {
        if (FAILED(SimConnect_Open(&sim, "Shot Director", 0, 0, 0, 0))) {
            logLine("ERROR", "SimConnect_Open failed: nothing will work");
            sim = 0;
            return;
        }
        const char* vars[][2] = {
            {"PLANE LATITUDE", "degrees"},
            {"PLANE LONGITUDE", "degrees"},
            {"PLANE ALTITUDE", "meters"},
            {"PLANE ALT ABOVE GROUND", "meters"},
            {"PLANE HEADING DEGREES TRUE", "degrees"},
            {"GROUND VELOCITY", "knots"},
            {"SIMULATION TIME", "seconds"},
            {"SIM ON GROUND", "bool"},
            {"CAMERA STATE", "number"},
            {"CAMERA VIEW TYPE AND INDEX:0", "number"},
            {"CAMERA VIEW TYPE AND INDEX:1", "number"},
            {"WING SPAN", "feet"},
        };
        for (const auto& v : vars) {
            check(SimConnect_AddToDataDefinition(sim, DEF_FRAME, v[0], v[1], SIMCONNECT_DATATYPE_FLOAT64), v[0]);
        }
        check(SimConnect_AddToDataDefinition(sim, DEF_TITLE, "TITLE", nullptr, SIMCONNECT_DATATYPE_STRING256),
              "TITLE");
        check(SimConnect_AddToDataDefinition(sim, DEF_CAMERA_WRITE, "CAMERA STATE", "number"), "CAMERA STATE");
        check(SimConnect_AddToDataDefinition(sim, DEF_CAMERA_WRITE, "CAMERA VIEW TYPE AND INDEX:0", "number"),
              "CAMERA VIEW TYPE");
        check(SimConnect_AddToDataDefinition(sim, DEF_CAMERA_WRITE, "CAMERA VIEW TYPE AND INDEX:1", "number"),
              "CAMERA VIEW INDEX");
        requestFrames(false);
        check(SimConnect_RequestDataOnSimObject(sim, REQ_TITLE, DEF_TITLE, SIMCONNECT_OBJECT_ID_USER,
                                                SIMCONNECT_PERIOD_SECOND, SIMCONNECT_DATA_REQUEST_FLAG_CHANGED),
              "request title");
        check(SimConnect_SubscribeToSystemEvent(sim, EVT_FRAME, "Frame"), "subscribe Frame");
        check(SimConnect_SubscribeToSystemEvent(sim, EVT_SIM_START, "SimStart"), "subscribe SimStart");
        check(SimConnect_SubscribeToSystemEvent(sim, EVT_SIM_STOP, "SimStop"), "subscribe SimStop");

        // The external API: one area for commands in, one for status out.
        check(SimConnect_MapClientDataNameToID(sim, kCommandArea, CD_COMMAND), "map command area");
        check(SimConnect_CreateClientData(sim, CD_COMMAND, kAreaSize, SIMCONNECT_CREATE_CLIENT_DATA_FLAG_DEFAULT),
              "create command area");
        check(SimConnect_MapClientDataNameToID(sim, kStatusArea, CD_STATUS), "map status area");
        check(SimConnect_CreateClientData(sim, CD_STATUS, kAreaSize, SIMCONNECT_CREATE_CLIENT_DATA_FLAG_DEFAULT),
              "create status area");
        check(SimConnect_AddToClientDataDefinition(sim, CDD_AREA, 0, kAreaSize), "define area");
        check(SimConnect_RequestClientData(sim, CD_COMMAND, REQ_COMMAND_AREA, CDD_AREA,
                                           SIMCONNECT_CLIENT_DATA_PERIOD_ON_SET,
                                           SIMCONNECT_CLIENT_DATA_REQUEST_FLAG_DEFAULT),
              "request command area");

        check(SimConnect_CallDispatch(sim, &Module::dispatchThunk, this), "SimConnect_CallDispatch");
        context.simConnected = true;
        logLine("INFO", "SimConnect ready");
    }

    /** Every simulator frame while a take plays; once a second otherwise. */
    void requestFrames(bool everyFrame) {
        if (!sim || (everyFrame == perFrame && frames > 0)) return;
        perFrame = everyFrame;
        check(SimConnect_RequestDataOnSimObject(sim, REQ_FRAME, DEF_FRAME, SIMCONNECT_OBJECT_ID_USER,
                                                everyFrame ? SIMCONNECT_PERIOD_SIM_FRAME : SIMCONNECT_PERIOD_SECOND),
              "request frame data");
    }

    void carryOut() {
        for (const SimCommand& c : commands) {
            if (c.kind == SimCommand::Kind::Place6dof) {
                check(SimConnect_CameraSetRelative6DOF(sim, static_cast<float>(c.x), static_cast<float>(c.y),
                                                       static_cast<float>(c.z), static_cast<float>(c.pitch),
                                                       static_cast<float>(c.bank), static_cast<float>(c.heading)),
                      "CameraSetRelative6DOF");
            } else {
                logLine("CAMERA", "t=%.3f write %d/%d/%d", context.wallSec, c.view.state, c.view.viewType,
                        c.view.viewIndex);
                CameraWrite w{static_cast<double>(c.view.state), static_cast<double>(c.view.viewType),
                              static_cast<double>(c.view.viewIndex)};
                check(SimConnect_SetDataOnSimObject(sim, DEF_CAMERA_WRITE, SIMCONNECT_OBJECT_ID_USER, 0, 0,
                                                    sizeof w, &w),
                      "write camera view");
            }
        }
        commands.clear();
        requestFrames(director.playing() || director.settling());
    }

    void pushStatus(bool force) {
        const std::string status = controller.statusJson(context);
        const double every = director.playing() ? 0.25 : 1.0;
        if (!force && status == lastStatus && context.wallSec - lastStatusWall < every) return;
        lastStatus = status;
        lastStatusWall = context.wallSec;
        fsCommBusCall(kStatusEvent, status.c_str(), static_cast<unsigned int>(status.size() + 1),
                      FsCommBusBroadcast_JS);
        if (sim && status.size() < kAreaSize) {
            char buf[kAreaSize];
            std::memset(buf, 0, sizeof buf);
            std::memcpy(buf, status.data(), status.size());
            SimConnect_SetClientData(sim, CD_STATUS, CDD_AREA, SIMCONNECT_CLIENT_DATA_SET_FLAG_DEFAULT, 0,
                                     kAreaSize, buf);
        }
    }

    void onCommand(const char* json, size_t size, bool fromCommBus) {
        bool statusChanged = false;
        const std::string reply = controller.handle(json, size, context, statusChanged);
        logLine("INFO", "command %.*s -> %s", static_cast<int>(size > 120 ? 120 : size), json, reply.c_str());
        if (fromCommBus) {
            fsCommBusCall(kReplyEvent, reply.c_str(), static_cast<unsigned int>(reply.size() + 1),
                          FsCommBusBroadcast_JS);
        }
        carryOut();
        if (statusChanged) pushStatus(true);
    }

    void onFrameData(const FrameData& d) {
        ++frames;
        context.aircraft.known = true;
        context.aircraft.onGround = d.onGround > 0.5;
        context.aircraft.groundSpeedKt = d.groundSpeedKt;
        context.aircraft.wingspanM = d.wingspanFt > 0 ? d.wingspanFt * kFeetToMetres : 0;
        context.camera = CameraReading{static_cast<int>(d.cameraState + 0.5), static_cast<int>(d.viewType + 0.5),
                                       static_cast<int>(d.viewIndex + 0.5)};
        if (context.camera.state != loggedCamera.state || context.camera.viewType != loggedCamera.viewType ||
            context.camera.viewIndex != loggedCamera.viewIndex) {
            loggedCamera = context.camera;
            logLine("CAMERA", "t=%.3f read %d/%d/%d (frame %lu)", context.wallSec, loggedCamera.state,
                    loggedCamera.viewType, loggedCamera.viewIndex, frames);
        }
        const Pose pose{d.latitude, d.longitude, d.altitude, d.altitudeAboveGround, d.heading, d.groundSpeedKt};
        const bool wasPlaying = director.playing();
        director.onFrame(d.simTime, context.wallSec, pose, context.camera, commands);
        carryOut();
        if (wasPlaying && !director.playing()) {
            const EndRecord* end = director.lastEnd();
            logLine("INFO", "take ended: %s", end ? endReasonName(end->reason) : "?");
            pushStatus(true);
        }
    }

    void onTick(float frameRate) {
        // The wall clock: visual frames keep coming while the simulation is paused.
        const double dt = frameRate > 1.0f ? 1.0 / frameRate : 0.05;
        context.wallSec += dt > 0.25 ? 0.25 : dt;
        director.onTick(context.wallSec, commands);
        if (!commands.empty()) carryOut();
        pushStatus(false);
    }

    void onDispatch(SIMCONNECT_RECV* data) {
        switch (data->dwID) {
            case SIMCONNECT_RECV_ID_SIMOBJECT_DATA: {
                auto* obj = reinterpret_cast<SIMCONNECT_RECV_SIMOBJECT_DATA*>(data);
                if (obj->dwRequestID == REQ_FRAME) {
                    onFrameData(*reinterpret_cast<const FrameData*>(&obj->dwData));
                } else if (obj->dwRequestID == REQ_TITLE) {
                    const auto* t = reinterpret_cast<const TitleData*>(&obj->dwData);
                    context.aircraft.title.assign(t->title, boundedLength(t->title, sizeof t->title));
                }
                break;
            }
            case SIMCONNECT_RECV_ID_CLIENT_DATA: {
                auto* cd = reinterpret_cast<SIMCONNECT_RECV_CLIENT_DATA*>(data);
                if (cd->dwRequestID == REQ_COMMAND_AREA) {
                    const char* json = reinterpret_cast<const char*>(&cd->dwData);
                    onCommand(json, boundedLength(json, kAreaSize), false);
                }
                break;
            }
            case SIMCONNECT_RECV_ID_EVENT_FRAME: {
                auto* f = reinterpret_cast<SIMCONNECT_RECV_EVENT_FRAME*>(data);
                onTick(f->fFrameRate);
                break;
            }
            case SIMCONNECT_RECV_ID_EVENT: {
                auto* e = reinterpret_cast<SIMCONNECT_RECV_EVENT*>(data);
                if (e->uEventID == EVT_SIM_STOP) {
                    // Back to the menus: no aircraft, and no take survives it.
                    director.stop(context.wallSec);
                    context.aircraft = AircraftInfo{};
                    pushStatus(true);
                }
                break;
            }
            case SIMCONNECT_RECV_ID_EXCEPTION: {
                auto* ex = reinterpret_cast<SIMCONNECT_RECV_EXCEPTION*>(data);
                logLine("WARN", "SimConnect exception %lu (packet %lu, index %lu)",
                        static_cast<unsigned long>(ex->dwException), static_cast<unsigned long>(ex->dwSendID),
                        static_cast<unsigned long>(ex->dwIndex));
                break;
            }
            case SIMCONNECT_RECV_ID_QUIT:
                context.simConnected = false;
                break;
            default:
                break;
        }
    }

    static void CALLBACK dispatchThunk(SIMCONNECT_RECV* data, DWORD, void* context) {
        static_cast<Module*>(context)->onDispatch(data);
    }

    static void onCommBusThunk(const char* buf, unsigned int size, void* context) {
        static_cast<Module*>(context)->onCommand(buf, size, true);
    }
};

Module* g_module = nullptr;

}  // namespace

extern "C" MSFS_CALLBACK void module_init(void) {
    g_module = new Module();
    g_module->init();
}

extern "C" MSFS_CALLBACK void module_deinit(void) {
    if (!g_module) return;
    g_module->shutdown();
    delete g_module;
    g_module = nullptr;
}
