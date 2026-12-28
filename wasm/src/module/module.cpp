// Shot Director standalone WASM module (MSFS 2020 SDK; runs in MSFS 2020 and 2024).
//
// - Reads the aircraft and the camera through SimConnect: once a second while idle, on every
//   simulator frame while a take plays or cues are armed (no per-frame cost otherwise). The aircraft's eyepoint,
//   engine type and engine positions give its shape (core/aircraft.h), so takes fit any aircraft.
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

#include <dirent.h>
#include <sys/stat.h>

#include <cerrno>
#include <cstdarg>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include <time.h>

#include "../core/aircraft.h"
#include "../core/airport.h"
#include "../core/controller.h"
#include "../core/director.h"
#include "../core/files.h"
#include "../core/motion.h"
#include "../core/triggers.h"

namespace {

using namespace sd;

constexpr const char* kCommandEvent = "SD_CMD";
constexpr const char* kReplyEvent = "SD_REPLY";
constexpr const char* kStatusEvent = "SD_STATUS";
constexpr const char* kCommandArea = "ShotDirector.Command";
constexpr const char* kStatusArea = "ShotDirector.Status";
constexpr DWORD kAreaSize = 8192;  // SimConnect's client data limit
constexpr double kFeetToMetres = 0.3048;
constexpr int kMaxEngines = 4;
/**
 * The object put on the ground for a moment to read how high it is there (spike S16): one of the
 * simulator's own, with no shape to see.
 */
constexpr const char* kProbeObject = "VfxSpawner";
/** A probe that has not answered by then is taken away. */
constexpr double kProbeSec = 5;

enum DataDefinition : SIMCONNECT_DATA_DEFINITION_ID {
    DEF_FRAME = 1,
    DEF_TITLE,
    DEF_CAMERA_WRITE,
    DEF_SHAPE,
    CDD_AREA,
    DEF_VIEW_COUNTS,
    DEF_STANCE,
    DEF_AIRPORT,
    DEF_GROUND,
    DEF_SYSTEMS,
    DEF_OWN_LEVERS,
};
enum Request : SIMCONNECT_DATA_REQUEST_ID {
    REQ_FRAME = 1,
    REQ_TITLE,
    REQ_COMMAND_AREA,
    REQ_SHAPE,
    REQ_VIEW_COUNTS,
    REQ_STANCE,
    REQ_AIRPORT_LIST,
    REQ_SYSTEMS,
    REQ_OWN_LEVERS,
    /** From here on, one number per airport read or ground height measured, never used twice. */
    REQ_FIRST_FREE = 1000,
};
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
    double pitchDeg;
    double bankDeg;
};
struct TitleData {
    char title[256];
    char model[64];  // ATC MODEL
};
/** Feet, from the reference point; engines 1 to 4 (zeros past the aircraft's last one). */
struct ShapeData {
    SIMCONNECT_DATA_XYZ eyepoint;
    double engineType;
    double engineCount;
    SIMCONNECT_DATA_XYZ engines[kMaxEngines];
};
/** `CAMERA VIEW TYPE AND INDEX MAX:1…5`: views of each type. */
struct ViewCountData {
    double counts[5];
};
/** How the aircraft stands on its wheels, to estimate where they are (core/aircraft.h). */
struct StanceData {
    double tailDragger;
    double cgHeightFt;
};
/** What the Director's triggers read besides the frame (core/triggers.h). */
struct SystemsData {
    double gearHandle;
    double parkingBrake;
};
/** FlyByWire's own levers (core/triggers.h, Lever); 0 on other aircraft. */
struct OwnLeversData {
    double gear;
    double parkingBrake;
};
/** What DEF_AIRPORT asks for, in its order. */
struct AirportRecord {
    double altitude;
    char name[64];
};
struct RunwayRecord {
    double latitude;
    double longitude;
    float heading;
    float lengthM;
    float widthM;
    int primaryNumber;
    int primaryDesignator;
    int secondaryNumber;
    int secondaryDesignator;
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

/** The work folder on disk, for the panel's Exports and Inbox (core/files.h). */
class WorkFolder : public Folder {
public:
    void setRoot(const std::string& root) { root_ = root; }

    bool ensureDir(const std::string& dir) override {
        if (root_.empty()) return false;
        const std::string p = path(dir);
        if (DIR* d = opendir(p.c_str())) {
            closedir(d);
            return true;
        }
        if (mkdir(p.c_str(), 0755) == 0) {
            logLine("INFO", "files: made %s", p.c_str());
            return true;
        }
        logLine("WARN", "files: mkdir %s failed (errno %d)", p.c_str(), errno);
        return false;
    }

    bool writeFile(const std::string& rel, const std::string& text) override {
        const std::string p = path(rel);
        FILE* f = std::fopen(p.c_str(), "wb");
        if (!f) {
            logLine("WARN", "files: can't write %s (errno %d)", p.c_str(), errno);
            return false;
        }
        const bool ok = std::fwrite(text.data(), 1, text.size(), f) == text.size();
        std::fclose(f);
        logLine("INFO", "files: wrote %s (%lu bytes)%s", p.c_str(), static_cast<unsigned long>(text.size()),
                ok ? "" : ", incomplete");
        return ok;
    }

    bool listFiles(const std::string& dir, std::vector<std::string>& names) override {
        names.clear();
        const std::string p = path(dir);
        DIR* d = opendir(p.c_str());
        if (!d) {
            logLine("WARN", "files: can't list %s (errno %d)", p.c_str(), errno);
            return false;
        }
        while (const dirent* e = readdir(d)) {
            if (e->d_type == DT_DIR) continue;
            const std::string name(e->d_name);
            if (name != "." && name != "..") names.push_back(name);
        }
        closedir(d);
        return true;
    }

    bool readFile(const std::string& rel, size_t maxBytes, std::string& text) override {
        text.clear();
        FILE* f = std::fopen(path(rel).c_str(), "rb");
        if (!f) return false;
        char buf[16384];
        size_t n = 0;
        bool ok = true;
        while ((n = std::fread(buf, 1, sizeof buf, f)) > 0) {
            if (text.size() + n > maxBytes) {
                ok = false;
                break;
            }
            text.append(buf, n);
        }
        std::fclose(f);
        return ok;
    }

private:
    /** `rel` under the work folder, with the work folder's own separator. */
    std::string path(const std::string& rel) const {
        std::string p = root_ + rel;
        if (root_.find('\\') != std::string::npos) {
            for (char& c : p) {
                if (c == '/') c = '\\';
            }
        }
        return p;
    }

    std::string root_;
};

struct Module {
    HANDLE sim = 0;  // an integer in the MSFS WASM headers, not a pointer
    Director director;
    Controller controller{director};
    WorkFolder folder;
    Context context;
    bool perFrame = false;
    double lastStatusWall = -1;
    std::string lastStatus;
    std::vector<SimCommand> commands;
    unsigned long frames = 0;
    // The Director's triggers, read while armed.
    bool readingSystems = false;
    OwnLeversData ownLevers{};
    Lever gearLever;
    Lever brakeLever;
    FlightSignals signals;
    int loggedCue = 0;
    bool loggedArmed = false;
    AircraftReadings readings;
    std::string loggedShape;
    std::string loggedGear;
    // Camera log: each view written and each change of the view read, on the module's clock, to
    // see what the simulator shows during a cut (a mode change shows another view first).
    CameraReading loggedCamera{-1, -1, -1};
    Motion motion;
    // The airport being read, and the objects measuring the ground, from creation to removal.
    DWORD nextRequest = REQ_FIRST_FREE;
    DWORD airportRequest = 0;
    struct Probe {
        DWORD request;
        int round;
        size_t index;
        double sinceWall;
        DWORD object;  // 0 until the simulator has made it
    };
    std::vector<Probe> probes;

    void init() {
        const std::string work = findWorkDir();
        if (!work.empty()) {
            g_logFile = std::fopen((work + "shot-director.log").c_str(), "w");
        }
        logLine("INFO", "Shot Director %s starting (work folder '%s')", SD_VERSION, work.c_str());
        folder.setRoot(work);
        controller.setFolder(&folder);
        logLine("INFO", "fit profiles: %d measured aircraft", static_cast<int>(controller.profiles().all().size()));
        // Made now, so the player finds them before the first export or import.
        folder.ensureDir(kExportsDir);
        folder.ensureDir(kInboxDir);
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
            {"PLANE PITCH DEGREES", "degrees"},
            {"PLANE BANK DEGREES", "degrees"},
        };
        for (const auto& v : vars) {
            check(SimConnect_AddToDataDefinition(sim, DEF_FRAME, v[0], v[1], SIMCONNECT_DATATYPE_FLOAT64), v[0]);
        }
        check(SimConnect_AddToDataDefinition(sim, DEF_TITLE, "TITLE", nullptr, SIMCONNECT_DATATYPE_STRING256),
              "TITLE");
        check(SimConnect_AddToDataDefinition(sim, DEF_TITLE, "ATC MODEL", nullptr, SIMCONNECT_DATATYPE_STRING64),
              "ATC MODEL");
        check(SimConnect_AddToDataDefinition(sim, DEF_SHAPE, "EYEPOINT POSITION", "feet", SIMCONNECT_DATATYPE_XYZ),
              "EYEPOINT POSITION");
        check(SimConnect_AddToDataDefinition(sim, DEF_SHAPE, "ENGINE TYPE", "enum", SIMCONNECT_DATATYPE_FLOAT64),
              "ENGINE TYPE");
        check(SimConnect_AddToDataDefinition(sim, DEF_SHAPE, "NUMBER OF ENGINES", "number",
                                             SIMCONNECT_DATATYPE_FLOAT64),
              "NUMBER OF ENGINES");
        for (int i = 1; i <= kMaxEngines; ++i) {
            char name[40];
            std::snprintf(name, sizeof name, "STRUCT ENGINE POSITION:%d", i);
            check(SimConnect_AddToDataDefinition(sim, DEF_SHAPE, name, "feet", SIMCONNECT_DATATYPE_XYZ), name);
        }
        // Apart from the shape: a simulator that doesn't know these leaves the shape whole.
        for (int t = 1; t <= 5; ++t) {
            char name[48];
            std::snprintf(name, sizeof name, "CAMERA VIEW TYPE AND INDEX MAX:%d", t);
            check(SimConnect_AddToDataDefinition(sim, DEF_VIEW_COUNTS, name, "number", SIMCONNECT_DATATYPE_FLOAT64),
                  name);
        }
        check(SimConnect_AddToDataDefinition(sim, DEF_STANCE, "IS TAIL DRAGGER", "bool", SIMCONNECT_DATATYPE_FLOAT64),
              "IS TAIL DRAGGER");
        check(SimConnect_AddToDataDefinition(sim, DEF_STANCE, "STATIC CG TO GROUND", "feet",
                                             SIMCONNECT_DATATYPE_FLOAT64),
              "STATIC CG TO GROUND");
        // Apart too: without them, the triggers on speed and height still work.
        check(SimConnect_AddToDataDefinition(sim, DEF_SYSTEMS, "GEAR HANDLE POSITION", "bool",
                                             SIMCONNECT_DATATYPE_FLOAT64),
              "GEAR HANDLE POSITION");
        check(SimConnect_AddToDataDefinition(sim, DEF_SYSTEMS, "BRAKE PARKING POSITION", "bool",
                                             SIMCONNECT_DATATYPE_FLOAT64),
              "BRAKE PARKING POSITION");
        check(SimConnect_AddToDataDefinition(sim, DEF_OWN_LEVERS, "L:A32NX_GEAR_HANDLE_POSITION", "number",
                                             SIMCONNECT_DATATYPE_FLOAT64),
              "A32NX gear lever");
        check(SimConnect_AddToDataDefinition(sim, DEF_OWN_LEVERS, "L:A32NX_PARK_BRAKE_LEVER_POS", "number",
                                             SIMCONNECT_DATATYPE_FLOAT64),
              "A32NX parking brake");
        // AirportRecord, RunwayRecord, then a runway's two displaced thresholds.
        static const char* const kAirportFields[] = {
            "OPEN AIRPORT", "ALTITUDE", "NAME64",
            "OPEN RUNWAY", "LATITUDE", "LONGITUDE", "HEADING", "LENGTH", "WIDTH", "PRIMARY_NUMBER",
            "PRIMARY_DESIGNATOR", "SECONDARY_NUMBER", "SECONDARY_DESIGNATOR",
            "OPEN PRIMARY_THRESHOLD", "LENGTH", "CLOSE PRIMARY_THRESHOLD",
            "OPEN SECONDARY_THRESHOLD", "LENGTH", "CLOSE SECONDARY_THRESHOLD",
            "CLOSE RUNWAY", "CLOSE AIRPORT"};
        for (const char* f : kAirportFields) check(SimConnect_AddToFacilityDefinition(sim, DEF_AIRPORT, f), f);
        check(SimConnect_AddToDataDefinition(sim, DEF_GROUND, "GROUND ALTITUDE", "meters", SIMCONNECT_DATATYPE_FLOAT64),
              "GROUND ALTITUDE");
        check(SimConnect_AddToDataDefinition(sim, DEF_CAMERA_WRITE, "CAMERA STATE", "number"), "CAMERA STATE");
        check(SimConnect_AddToDataDefinition(sim, DEF_CAMERA_WRITE, "CAMERA VIEW TYPE AND INDEX:0", "number"),
              "CAMERA VIEW TYPE");
        check(SimConnect_AddToDataDefinition(sim, DEF_CAMERA_WRITE, "CAMERA VIEW TYPE AND INDEX:1", "number"),
              "CAMERA VIEW INDEX");
        requestFrames(false);
        // Title, type and shape every second, not only on a change: they are dropped on SimStop
        // (another aircraft may come next), and an unchanged aircraft would not be sent again.
        check(SimConnect_RequestDataOnSimObject(sim, REQ_TITLE, DEF_TITLE, SIMCONNECT_OBJECT_ID_USER,
                                                SIMCONNECT_PERIOD_SECOND),
              "request title");
        check(SimConnect_RequestDataOnSimObject(sim, REQ_SHAPE, DEF_SHAPE, SIMCONNECT_OBJECT_ID_USER,
                                                SIMCONNECT_PERIOD_SECOND),
              "request aircraft shape");
        check(SimConnect_RequestDataOnSimObject(sim, REQ_VIEW_COUNTS, DEF_VIEW_COUNTS, SIMCONNECT_OBJECT_ID_USER,
                                                SIMCONNECT_PERIOD_SECOND),
              "request view counts");
        check(SimConnect_RequestDataOnSimObject(sim, REQ_STANCE, DEF_STANCE, SIMCONNECT_OBJECT_ID_USER,
                                                SIMCONNECT_PERIOD_SECOND),
              "request stance");
        requestOwnLevers(false);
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

    /** Every simulator frame while a take plays or cues are armed; once a second otherwise. */
    void requestFrames(bool everyFrame) {
        if (!sim || (everyFrame == perFrame && frames > 0)) return;
        perFrame = everyFrame;
        check(SimConnect_RequestDataOnSimObject(sim, REQ_FRAME, DEF_FRAME, SIMCONNECT_OBJECT_ID_USER,
                                                everyFrame ? SIMCONNECT_PERIOD_SIM_FRAME : SIMCONNECT_PERIOD_SECOND),
              "request frame data");
    }

    /** What the triggers need besides the frame, on every simulator frame while armed. */
    void requestSystems(bool on) {
        if (!sim || on == readingSystems) return;
        readingSystems = on;
        signals.hasSystems = false;
        check(SimConnect_RequestDataOnSimObject(sim, REQ_SYSTEMS, DEF_SYSTEMS, SIMCONNECT_OBJECT_ID_USER,
                                                on ? SIMCONNECT_PERIOD_SIM_FRAME : SIMCONNECT_PERIOD_NEVER),
              "request systems");
        requestOwnLevers(on);
    }

    /** Once a second unless armed: whether the aircraft uses them is known before the cues are. */
    void requestOwnLevers(bool everyFrame) {
        check(SimConnect_RequestDataOnSimObject(sim, REQ_OWN_LEVERS, DEF_OWN_LEVERS, SIMCONNECT_OBJECT_ID_USER,
                                                everyFrame ? SIMCONNECT_PERIOD_SIM_FRAME : SIMCONNECT_PERIOD_SECOND),
              "request own levers");
    }

    /** How often the simulator is read, for what is going on now. */
    void updateRates() {
        requestFrames(director.playing() || director.settling() || controller.armed());
        requestSystems(controller.armed());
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
        updateRates();
    }

    void pushStatus(bool force) {
        const std::string status = controller.statusJson(context);
        const double every = director.playing() ? 0.25 : 1.0;
        // Armed, the aircraft is read on every frame: its position alone would push every one of them.
        if (!force && controller.armed() && !director.playing() && context.wallSec - lastStatusWall < 0.25) return;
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
        // A measurement saved or forgotten shows in the aircraft's log line.
        if (statusChanged && readings.hasEyepoint) updateShape();
        if (fromCommBus) {
            fsCommBusCall(kReplyEvent, reply.c_str(), static_cast<unsigned int>(reply.size() + 1),
                          FsCommBusBroadcast_JS);
        }
        carryOut();
        logCues();
        if (statusChanged) pushStatus(true);
    }

    /** Real time in seconds, from an arbitrary start. */
    static double clockSec() {
        timespec t{};
        clock_gettime(CLOCK_MONOTONIC, &t);
        return static_cast<double>(t.tv_sec) + static_cast<double>(t.tv_nsec) / 1e9;
    }

    void onFrameData(const FrameData& d) {
        const double readSec = clockSec();
        ++frames;
        context.aircraft.known = true;
        context.aircraft.onGround = d.onGround > 0.5;
        context.aircraft.groundSpeedKt = d.groundSpeedKt;
        context.aircraft.position = WorldPoint{d.latitude, d.longitude, d.altitude};
        context.aircraft.heading = d.heading;
        context.aircraft.wingspanM = d.wingspanFt > 0 ? d.wingspanFt * kFeetToMetres : 0;
        if (readings.wingspanM != context.aircraft.wingspanM) {
            readings.wingspanM = context.aircraft.wingspanM;
            updateShape();
        }
        context.camera = CameraReading{static_cast<int>(d.cameraState + 0.5), static_cast<int>(d.viewType + 0.5),
                                       static_cast<int>(d.viewIndex + 0.5)};
        if (context.camera.state != loggedCamera.state || context.camera.viewType != loggedCamera.viewType ||
            context.camera.viewIndex != loggedCamera.viewIndex) {
            loggedCamera = context.camera;
            logLine("CAMERA", "t=%.3f read %d/%d/%d (frame %lu)", context.wallSec, loggedCamera.state,
                    loggedCamera.viewType, loggedCamera.viewIndex, frames);
        }
        const Pose pose{d.latitude,        d.longitude,      d.altitude,  d.altitudeAboveGround,
                        d.heading,         d.groundSpeedKt,  -d.pitchDeg, -d.bankDeg};
        signals.onGround = context.aircraft.onGround;
        signals.groundSpeedKt = d.groundSpeedKt;
        signals.pitchDeg = pose.pitch;
        signals.heightFt = d.altitudeAboveGround / kFeetToMetres;
        const bool cued = controller.onSignals(d.simTime, signals, context);
        if (cued) logCues();
        const bool wasPlaying = director.playing();
        // The camera sent now is drawn on the next frame, on an aircraft that has moved on (ADR-0010).
        motion.add(d.simTime, readSec, pose);
        director.onFrame(d.simTime, context.wallSec, motion.next(), context.camera, commands);
        carryOut();
        if (wasPlaying && !director.playing()) {
            const EndRecord* end = director.lastEnd();
            logLine("INFO", "take ended: %s", end ? endReasonName(end->reason) : "?");
            pushStatus(true);
        } else if (cued) {
            pushStatus(true);
        }
    }

    /** Logs the arming, each cue that starts its take or is skipped, and the disarming. */
    void logCues() {
        const CueRecord* last = controller.lastCue();
        if (last && last->seq != loggedCue) {
            loggedCue = last->seq;
            logLine("INFO", "cue %s at %.0f kt, %.0f ft: \"%s\" %s%s", triggerName(last->trigger.kind),
                    signals.groundSpeedKt, signals.heightFt, last->title.c_str(),
                    last->error.empty() ? "started" : "skipped: ", last->error.c_str());
        }
        if (controller.armed() == loggedArmed) return;
        loggedArmed = controller.armed();
        logLine("INFO", loggedArmed ? "cues armed" : "cues disarmed");
    }

    static Vec3 metres(const SIMCONNECT_DATA_XYZ& p) {
        return Vec3{p.x * kFeetToMetres, p.y * kFeetToMetres, p.z * kFeetToMetres};
    }

    void onShapeData(const ShapeData& d) {
        readings.hasEyepoint = true;
        readings.eyepoint = metres(d.eyepoint);
        readings.engineType = static_cast<int>(d.engineType + 0.5);
        readings.engines.clear();
        const int count = static_cast<int>(d.engineCount + 0.5);
        for (int i = 0; i < count && i < kMaxEngines; ++i) readings.engines.push_back(metres(d.engines[i]));
        // 6DOF positions are relative to the eyepoint: this one, not the A32NX's.
        director.setEyepoint(readings.eyepoint);
        context.aircraft.hasEyepoint = true;
        context.aircraft.eyepoint = readings.eyepoint;
        context.aircraft.engines = readings.engines;
        updateShape();
    }

    void onStanceData(const StanceData& d) {
        readings.hasStance = true;
        readings.tailDragger = d.tailDragger > 0.5;
        readings.cgHeightM = d.cgHeightFt * kFeetToMetres;
        updateShape();
    }

    /** Estimates the shape again from the readings, and logs it when it changes. */
    void updateShape() {
        context.aircraft.shape = estimateShape(readings);
        const FittedShape fitted = controller.fittedShape(context.aircraft);
        // From the shape takes fit, so a measured nose places the nose wheel too.
        const AircraftGear gear = findGear(readings, fitted.shape);
        context.aircraft.gear = gear;
        logGear(gear);
        char line[320];
        std::snprintf(line, sizeof line,
                      "aircraft: wingspan %.2f m, engine type %d, %d engines, eyepoint (%.2f, %.2f, %.2f) -> "
                      "length %.2f m, nose %.2f m%s",
                      readings.wingspanM, readings.engineType, static_cast<int>(readings.engines.size()),
                      readings.eyepoint.x, readings.eyepoint.y, readings.eyepoint.z, fitted.shape.lengthM,
                      fitted.shape.noseM, fitted.measured ? " (measured)" : "");
        if (loggedShape != line) {
            loggedShape = line;
            logLine("INFO", "%s", line);
        }
    }

    /** Logs the gear when it changes, with the engine that tells a known aircraft. */
    void logGear(const AircraftGear& gear) {
        const Vec3 e = readings.engines.empty() ? Vec3{} : readings.engines[0];
        char line[320];
        std::snprintf(line, sizeof line,
                      "gear: engine 1 (%.2f, %.2f, %.2f), tail dragger %d, CG height %.2f m -> %s, "
                      "nose %d (%.2f, %.2f), right (%.2f, %.2f, %.2f)",
                      e.x, e.y, e.z, readings.tailDragger ? 1 : 0, readings.cgHeightM,
                      !gear.known ? "unknown" : gear.estimated ? "estimated" : "from its files", gear.hasNose ? 1 : 0,
                      gear.nose.y, gear.nose.z, gear.right.x, gear.right.y, gear.right.z);
        if (loggedGear == line) return;
        loggedGear = line;
        logLine("INFO", "%s", line);
    }

    // Airport spots ---------------------------------------------------------------------------------

    /** Asks the simulator what the `airport` and `ground` commands wait for. */
    void askForSpots() {
        AirportFinder& airports = controller.airports();
        switch (airports.next(context.wallSec)) {
            case AirportFinder::Ask::List:
                check(SimConnect_RequestFacilitiesList_EX1(sim, SIMCONNECT_FACILITY_LIST_TYPE_AIRPORT,
                                                           REQ_AIRPORT_LIST),
                      "request airports");
                break;
            case AirportFinder::Ask::Details:
                airportRequest = nextRequest++;
                check(SimConnect_RequestFacilityData(sim, DEF_AIRPORT, airportRequest, airports.asked().c_str(), ""),
                      "request airport");
                break;
            case AirportFinder::Ask::Nothing:
                break;
        }
        std::vector<GroundPoint> points;
        if (controller.ground().next(context.wallSec, points)) {
            for (size_t i = 0; i < points.size(); ++i) {
                SIMCONNECT_DATA_INITPOSITION at{};
                at.Latitude = points[i].latitude;
                at.Longitude = points[i].longitude;
                at.Altitude = context.aircraft.position.altitude / kFeetToMetres;
                at.OnGround = 1;
                const Probe probe{nextRequest++, controller.ground().round(), i, context.wallSec, 0};
                if (FAILED(SimConnect_AICreateSimulatedObject(sim, kProbeObject, at, probe.request))) continue;
                probes.push_back(probe);
            }
        }
        for (size_t i = probes.size(); i-- > 0;) {
            if (context.wallSec - probes[i].sinceWall > kProbeSec) dropProbe(i);
        }
    }

    void dropProbe(size_t i) {
        if (probes[i].object != 0)
            check(SimConnect_AIRemoveObject(sim, probes[i].object, nextRequest++), "remove ground probe");
        probes.erase(probes.begin() + static_cast<std::ptrdiff_t>(i));
    }

    /** The module makes no other objects: one that belongs to no probe came too late, and goes. */
    void onObjectMade(DWORD request, DWORD object) {
        for (Probe& p : probes) {
            if (p.request != request) continue;
            p.object = object;
            check(SimConnect_RequestDataOnSimObject(sim, request, DEF_GROUND, object, SIMCONNECT_PERIOD_ONCE),
                  "read ground height");
            return;
        }
        check(SimConnect_AIRemoveObject(sim, object, nextRequest++), "remove late ground probe");
    }

    /** Keeps the height a probe read, and takes its object away. */
    void onProbeData(DWORD request, const void* data) {
        for (size_t i = 0; i < probes.size(); ++i) {
            if (probes[i].request != request) continue;
            double metres = 0;
            std::memcpy(&metres, data, sizeof metres);
            controller.ground().height(probes[i].round, probes[i].index, metres);
            dropProbe(i);
            return;
        }
    }

    void onAirportList(const SIMCONNECT_RECV_AIRPORT_LIST& list) {
        AirportFinder& airports = controller.airports();
        for (DWORD i = 0; i < list.dwArraySize; ++i) {
            const auto& a = list.rgData[i];
            airports.listed(std::string(a.Ident, boundedLength(a.Ident, sizeof a.Ident)), a.Latitude, a.Longitude);
        }
        // An empty list says it is message 0 of 0.
        if (list.dwEntryNumber + 1 >= list.dwOutOf) airports.listEnd();
    }

    void onAirportData(const SIMCONNECT_RECV_FACILITY_DATA& d) {
        if (d.UserRequestId != airportRequest) return;
        AirportFinder& airports = controller.airports();
        const char* data = reinterpret_cast<const char*>(&d.Data);
        const size_t size = d.dwSize - static_cast<size_t>(data - reinterpret_cast<const char*>(&d));
        if (d.Type == SIMCONNECT_FACILITY_DATA_AIRPORT && size >= sizeof(AirportRecord)) {
            AirportRecord r;
            std::memcpy(&r, data, sizeof r);
            airports.details(std::string(r.name, boundedLength(r.name, sizeof r.name)), r.altitude);
        } else if (d.Type == SIMCONNECT_FACILITY_DATA_RUNWAY && size >= sizeof(RunwayRecord)) {
            RunwayRecord r;
            std::memcpy(&r, data, sizeof r);
            Runway runway;
            runway.latitude = r.latitude;
            runway.longitude = r.longitude;
            runway.heading = r.heading;
            runway.lengthM = r.lengthM;
            runway.widthM = r.widthM;
            runway.primary.name = runwayName(r.primaryNumber, r.primaryDesignator);
            runway.secondary.name = runwayName(r.secondaryNumber, r.secondaryDesignator);
            airports.runway(d.UniqueRequestId, runway);
        } else if (d.Type == SIMCONNECT_FACILITY_DATA_PAVEMENT && size >= sizeof(float)) {
            float lengthM = 0;
            std::memcpy(&lengthM, data, sizeof lengthM);
            airports.threshold(d.ParentUniqueRequestId, lengthM);
        }
    }

    void onTick(float frameRate) {
        // The wall clock: visual frames keep coming while the simulation is paused.
        const double dt = frameRate > 1.0f ? 1.0 / frameRate : 0.05;
        context.wallSec += dt > 0.25 ? 0.25 : dt;
        director.onTick(context.wallSec, commands);
        if (!commands.empty()) carryOut();
        if (sim) askForSpots();
        pushStatus(false);
    }

    void onDispatch(SIMCONNECT_RECV* data) {
        switch (data->dwID) {
            case SIMCONNECT_RECV_ID_SIMOBJECT_DATA: {
                auto* obj = reinterpret_cast<SIMCONNECT_RECV_SIMOBJECT_DATA*>(data);
                if (obj->dwRequestID >= REQ_FIRST_FREE) {
                    onProbeData(obj->dwRequestID, &obj->dwData);
                } else if (obj->dwRequestID == REQ_FRAME) {
                    onFrameData(*reinterpret_cast<const FrameData*>(&obj->dwData));
                } else if (obj->dwRequestID == REQ_SHAPE) {
                    // A variable the simulator doesn't know is left out: then the block is short.
                    // (offsetof is not portable here: the SimConnect structs inherit.)
                    const size_t header = static_cast<size_t>(reinterpret_cast<const char*>(&obj->dwData) -
                                                              reinterpret_cast<const char*>(obj));
                    if (data->dwSize >= header + sizeof(ShapeData)) {
                        onShapeData(*reinterpret_cast<const ShapeData*>(&obj->dwData));
                    } else {
                        logLine("WARN", "aircraft shape: %lu bytes, expected %lu",
                                static_cast<unsigned long>(data->dwSize - header),
                                static_cast<unsigned long>(sizeof(ShapeData)));
                    }
                } else if (obj->dwRequestID == REQ_SYSTEMS) {
                    const size_t header = static_cast<size_t>(reinterpret_cast<const char*>(&obj->dwData) -
                                                              reinterpret_cast<const char*>(obj));
                    if (readingSystems && data->dwSize >= header + sizeof(SystemsData)) {
                        const auto* s = reinterpret_cast<const SystemsData*>(&obj->dwData);
                        signals.hasSystems = true;
                        signals.gearDown = gearLever.read(ownLevers.gear, s->gearHandle > 0.5);
                        signals.parkingBrake = brakeLever.read(ownLevers.parkingBrake, s->parkingBrake > 0.5);
                    }
                } else if (obj->dwRequestID == REQ_OWN_LEVERS) {
                    const size_t header = static_cast<size_t>(reinterpret_cast<const char*>(&obj->dwData) -
                                                              reinterpret_cast<const char*>(obj));
                    if (data->dwSize >= header + sizeof(OwnLeversData)) {
                        ownLevers = *reinterpret_cast<const OwnLeversData*>(&obj->dwData);
                        gearLever.read(ownLevers.gear, false);
                        brakeLever.read(ownLevers.parkingBrake, false);
                    }
                } else if (obj->dwRequestID == REQ_STANCE) {
                    const size_t header = static_cast<size_t>(reinterpret_cast<const char*>(&obj->dwData) -
                                                              reinterpret_cast<const char*>(obj));
                    if (data->dwSize >= header + sizeof(StanceData))
                        onStanceData(*reinterpret_cast<const StanceData*>(&obj->dwData));
                } else if (obj->dwRequestID == REQ_VIEW_COUNTS) {
                    const size_t header = static_cast<size_t>(reinterpret_cast<const char*>(&obj->dwData) -
                                                              reinterpret_cast<const char*>(obj));
                    if (data->dwSize >= header + sizeof(ViewCountData)) {
                        const auto* v = reinterpret_cast<const ViewCountData*>(&obj->dwData);
                        bool changed = false;
                        for (int t = 0; t < 5; ++t) {
                            const double n = v->counts[t];
                            const int count = n > 0 && n < 1000 ? static_cast<int>(n + 0.5) : 0;
                            changed = changed || count != context.aircraft.viewCounts[t];
                            context.aircraft.viewCounts[t] = count;
                        }
                        if (changed)
                            logLine("INFO", "views: pilot %d, instrument %d, quickview %d, external %d, fixed %d",
                                context.aircraft.viewCounts[0], context.aircraft.viewCounts[1],
                                context.aircraft.viewCounts[2], context.aircraft.viewCounts[3],
                                context.aircraft.viewCounts[4]);
                    }
                } else if (obj->dwRequestID == REQ_TITLE) {
                    const auto* t = reinterpret_cast<const TitleData*>(&obj->dwData);
                    context.aircraft.title.assign(t->title, boundedLength(t->title, sizeof t->title));
                    context.aircraft.model.assign(t->model, boundedLength(t->model, sizeof t->model));
                }
                break;
            }
            case SIMCONNECT_RECV_ID_ASSIGNED_OBJECT_ID: {
                auto* made = reinterpret_cast<SIMCONNECT_RECV_ASSIGNED_OBJECT_ID*>(data);
                onObjectMade(made->dwRequestID, made->dwObjectID);
                break;
            }
            case SIMCONNECT_RECV_ID_AIRPORT_LIST:
                onAirportList(*reinterpret_cast<SIMCONNECT_RECV_AIRPORT_LIST*>(data));
                break;
            case SIMCONNECT_RECV_ID_FACILITY_DATA:
                onAirportData(*reinterpret_cast<SIMCONNECT_RECV_FACILITY_DATA*>(data));
                break;
            case SIMCONNECT_RECV_ID_FACILITY_DATA_END:
                if (reinterpret_cast<SIMCONNECT_RECV_FACILITY_DATA_END*>(data)->RequestId == airportRequest)
                    controller.airports().detailsEnd();
                break;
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
                    // Back to the menus: no aircraft, and no take or cue survives it.
                    director.stop(context.wallSec);
                    controller.flightEnded();
                    logCues();
                    updateRates();
                    context.aircraft = AircraftInfo{};
                    readings = AircraftReadings{};
                    ownLevers = OwnLeversData{};
                    gearLever = Lever{};
                    brakeLever = Lever{};
                    motion.clear();
                    controller.airports().clear();
                    controller.ground().clear();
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
