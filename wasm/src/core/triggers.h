// What the aircraft just did, for the Director's cues (docs/ux-flows.md, "Director"): fed one
// reading per simulator frame while armed. No SimConnect here, so it is tested natively.
//
// The first reading is only where things stand: a gear already up or a height already passed is not
// an event. Times are the simulator's, so a pause holds them.
#pragma once

#include <string>

namespace sd {

/** The names are the protocol's (`on`): see kTriggerNames in triggers.cpp. */
enum class TriggerKind {
    Taxi,           // on the ground, the speed rises through 5 kt
    TakeoffRoll,    // on the ground, the speed rises through 40 kt
    Rotation,       // the nose comes up in the roll; at lift-off at the latest
    Liftoff,        // airborne, for long enough not to be a bump
    GearUp,         // the gear handle, in flight
    GearDown,
    Climb,          // the height above the ground rises through `heightFt`
    Descend,        // ...or falls through it
    Touchdown,      // the first contact after a flight (a bounce is not another one)
    RunwayVacated,  // off the runway it landed or rolled on
    ParkingBrake,   // set, on the ground
};
constexpr int kTriggerCount = 11;

const char* triggerName(TriggerKind kind);
/** False when no trigger has this name. */
bool triggerFromName(const std::string& name, TriggerKind& out);
/** Whether the trigger needs a height (`climb`, `descend`). */
bool triggerHasHeight(TriggerKind kind);

struct Trigger {
    TriggerKind kind = TriggerKind::Taxi;
    double heightFt = 0;
};

constexpr double kMinTriggerHeightFt = 100;
constexpr double kMaxTriggerHeightFt = 10000;

/** One reading of the aircraft. */
struct FlightSignals {
    bool onGround = true;
    double groundSpeedKt = 0;
    double pitchDeg = 0;  // nose up
    double heightFt = 0;  // above the ground
    bool onRunway = false;  // worked out by the controller
    /** Whether the two below were read: they come apart, and maybe a frame later. */
    bool hasSystems = false;
    bool gearDown = true;  // the handle
    bool parkingBrake = false;
};

/**
 * A lever some aircraft keep in a variable of their own (`L:`). On FlyByWire's A32NX the simulator's
 * parking brake stays off, and its gear handle follows the gear, seconds late (spike S18). An aircraft
 * without that variable reads 0: it counts from the first time it reads anything else.
 */
class Lever {
public:
    bool read(double own, bool simulators) {
        used_ = used_ || own > 0.5;
        return used_ ? own > 0.5 : simulators;
    }

private:
    bool used_ = false;
};

class TriggerWatch {
public:
    /** Forgets everything: the next reading is only where things stand. */
    void reset() { *this = TriggerWatch(); }
    void update(double simTimeSec, const FlightSignals& now);
    /** Whether the last reading set this trigger off. */
    bool fires(const Trigger& trigger) const;

private:
    // Landed: touched down, and not yet settled on its wheels (it may bounce).
    enum class Phase { Ground, Air, Landed };

    void fire(TriggerKind kind) { fired_[static_cast<int>(kind)] = true; }
    void updatePhase(double t, const FlightSignals& now);
    void updateRoll(const FlightSignals& now);
    void updateRunway(double t, const FlightSignals& now);

    bool started_ = false;
    double time_ = 0;
    FlightSignals last_;
    double fromFt_ = 0;  // the height before the last reading
    bool fired_[kTriggerCount] = {};

    Phase phase_ = Phase::Ground;
    double contactSince_ = 0;  // when `onGround` last changed
    double airSince_ = 0;      // when the flight began
    // Slow enough since the last time for the speed to rise again: braking through 40 kt is no roll.
    bool taxiReady_ = false;
    bool rollReady_ = false;
    bool rolling_ = false;  // above the roll's speed, on the wheels
    double lowestPitch_ = 0;
    bool rotated_ = false;
    bool landed_ = false;       // since the last runway was left
    bool usedRunway_ = false;   // landed or rolled on it, not only crossed it
    bool offRunway_ = false;
    double offRunwaySince_ = 0;
};

}  // namespace sd
