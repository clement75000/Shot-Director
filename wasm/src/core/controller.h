// Commands in, status out: the protocol of apps/panel/src/protocol.ts (version 1), shared by the
// CommBus (the toolbar panel) and the client data area (external apps such as Remote Cockpit).
#pragma once

#include <string>
#include <vector>

#include "aircraft.h"
#include "director.h"
#include "files.h"

#ifndef SD_VERSION
#define SD_VERSION "0.0.0-dev"
#endif

namespace sd {

constexpr int kProtocolVersion = 1;

/** The aircraft as the module last read it. */
struct AircraftInfo {
    bool known = false;
    std::string title;
    std::string model;  // ATC MODEL: the aircraft type, e.g. A20N
    bool onGround = true;
    double groundSpeedKt = 0;
    double wingspanM = 0;  // 0: the aircraft does not say
    AircraftShape shape;   // estimated (aircraft.h)
};

/** What the module knows when a command arrives. */
struct Context {
    bool simConnected = false;
    AircraftInfo aircraft;
    CameraReading camera;
    double wallSec = 0;
};

class Controller {
public:
    explicit Controller(Director& director) : director_(director) {}

    /** The work folder, for `export`, `inbox` and `folder` (the panel's files); without it they fail. */
    void setFolder(Folder* folder) { folder_ = folder; }

    /**
     * Handles one command (JSON text) and returns the reply JSON. `statusChanged` is set when the
     * status should be pushed now.
     */
    std::string handle(const char* json, size_t length, const Context& context, bool& statusChanged);

    /** The status pushed on SD_STATUS. */
    std::string statusJson(const Context& context) const;

private:
    std::string exportFile(int id, const JsonValue& cmd);
    std::string inbox(int id);
    std::string listFolder(int id);

    Director& director_;
    Folder* folder_ = nullptr;
};

}  // namespace sd
