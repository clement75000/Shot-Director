// Commands in, status out: the protocol of apps/panel/src/protocol.ts (version 1), shared by the
// CommBus (the toolbar panel) and the client data area (external apps such as Remote Cockpit).
#pragma once

#include <string>
#include <vector>

#include "aircraft.h"
#include "airport.h"
#include "director.h"
#include "files.h"
#include "fit_profiles.h"
#include "triggers.h"

#ifndef SD_VERSION
#define SD_VERSION "0.0.0-dev"
#endif

namespace sd {

constexpr int kProtocolVersion = 1;
/** Cues armed at once. */
constexpr size_t kMaxCues = 16;
/** How long a cue whose take can't play yet waits for it, in simulator seconds. */
constexpr double kCueWaitSec = 5;

/** The aircraft as the module last read it. */
struct AircraftInfo {
    bool known = false;
    std::string title;
    std::string model;  // ATC MODEL: the aircraft type, e.g. A20N
    bool onGround = true;
    double groundSpeedKt = 0;
    WorldPoint position;   // read with the two above
    double heading = 0;    // degrees true, read with them too
    double wingspanM = 0;  // 0: the aircraft does not say
    AircraftShape shape;   // estimated (aircraft.h)
    bool hasEyepoint = false;
    Vec3 eyepoint;              // EYEPOINT POSITION: camera positions are relative to it
    std::vector<Vec3> engines;  // STRUCT ENGINE POSITION:1…n: points of interest engine1…engine4
    AircraftGear gear;          // points of interest gearNose, gearLeft and gearRight (aircraft.h)
    /**
     * `CAMERA VIEW TYPE AND INDEX MAX:1…5`: how many views of each type (pilot, instrument,
     * quickview, external quickview, fixed) the aircraft has; 0 when the simulator does not say.
     * An upper bound: pilot views count from 1, and an index past the last snaps to it.
     */
    int viewCounts[5] = {0, 0, 0, 0, 0};
};

/** The shape a take fits to: the player's measurement when there is one, otherwise the estimate. */
struct FittedShape {
    AircraftShape shape;
    bool measured = false;
};

/** What the module knows when a command arrives. */
struct Context {
    bool simConnected = false;
    AircraftInfo aircraft;
    CameraReading camera;
    double wallSec = 0;
};

/** A take that starts by itself when the aircraft does something. */
struct Cue {
    // Due: its trigger fired, and its take can't play yet (an in-flight take at rotation).
    enum class State { Waiting, Due, Fired, Skipped };
    Trigger trigger;
    Take take;
    State state = State::Waiting;
};

/** What became of a cue, or of the arming, for the status. */
struct CueRecord {
    int seq = 0;
    Trigger trigger;
    std::string title;
    std::string error;  // empty: its take started
};

class Controller {
public:
    explicit Controller(Director& director) : director_(director) {}

    /**
     * The work folder, for `export`, `inbox` and `folder` (the panel's files) and the fit profiles,
     * which are read from it now; without it those fail.
     */
    void setFolder(Folder* folder);

    /**
     * Handles one command (JSON text) and returns the reply JSON. `statusChanged` is set when the
     * status should be pushed now.
     */
    std::string handle(const char* json, size_t length, const Context& context, bool& statusChanged);

    /** The status pushed on SD_STATUS. */
    std::string statusJson(const Context& context) const;

    /** The shape takes fit to on the aircraft flown now. */
    FittedShape fittedShape(const AircraftInfo& aircraft) const;

    const FitProfiles& profiles() const { return profiles_; }

    /** Whether cues are armed: the module then feeds `onSignals` on every simulator frame. */
    bool armed() const { return armed_; }
    /**
     * One simulator frame while armed: starts the take of a cue whose trigger fired. True when the
     * status should be pushed now. Call before Director::onFrame.
     */
    bool onSignals(double simTimeSec, const FlightSignals& signals, const Context& context);
    /** The flight is over: nothing stays armed. */
    void flightEnded();
    /** The last cue that started or was skipped. */
    const CueRecord* lastCue() const { return lastCue_.seq > 0 ? &lastCue_ : nullptr; }

    /** What the `airport` and `ground` commands wait for: the module asks the simulator. */
    AirportFinder& airports() { return airports_; }
    GroundProbe& ground() { return ground_; }

private:
    std::string fit(int id, const JsonValue& cmd, const Context& context, bool& statusChanged);
    /** The kept profiles, as the protocol carries them. */
    std::string listProfiles(int id) const;
    std::string exportFile(int id, const JsonValue& cmd);
    std::string inbox(int id);
    std::string listFolder(int id);
    std::string airport(int id, const Context& context);
    std::string groundHeights(int id, const JsonValue& cmd, const Context& context);

    std::string arm(int id, const JsonValue& cmd, const Context& context);
    void disarm(const char* why);
    /** Why it can't start now; empty when it did. `options` carries the player's settings. */
    std::string startTake(const Take& take, RunOptions options, const Context& context);
    void settle(Cue& cue, Cue::State state, const std::string& error);
    /** Whether the aircraft is on a runway: only looked up while a cue waits for it to leave one. */
    bool onRunway(const FlightSignals& signals, const Context& context);
    void writeDirector(JsonWriter& w) const;

    Director& director_;
    Folder* folder_ = nullptr;
    FitProfiles profiles_;
    AirportFinder airports_;
    GroundProbe ground_;

    bool armed_ = false;
    const char* ended_ = nullptr;  // why the last arming ended
    std::vector<Cue> cues_;
    RunOptions cueOptions_;
    TriggerWatch watch_;
    int due_ = -1;
    double dueSince_ = 0;
    /** The take playing (or the last one) was started by a cue: Stop then disarms too. */
    bool cueTake_ = false;
    CueRecord lastCue_;
};

}  // namespace sd
