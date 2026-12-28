#include "triggers.h"

#include <algorithm>

namespace sd {

namespace {

constexpr double kTaxiKt = 5;
constexpr double kTaxiResetKt = 2;
constexpr double kRollKt = 40;
constexpr double kRollResetKt = 30;
constexpr double kRotationDeg = 3;
/** Airborne this long: more than a bump on the runway. */
constexpr double kLiftoffSec = 0.3;
/** A contact ends a flight, and a flight follows a bounce, only when it lasted this long. */
constexpr double kSettledSec = 2;
constexpr double kVacatedSec = 2;

constexpr const char* kTriggerNames[kTriggerCount] = {
    "taxi",    "takeoffRoll", "rotation",  "liftoff",       "gearUp",       "gearDown",
    "climb",   "descend",     "touchdown", "runwayVacated", "parkingBrake",
};

}  // namespace

const char* triggerName(TriggerKind kind) { return kTriggerNames[static_cast<int>(kind)]; }

bool triggerFromName(const std::string& name, TriggerKind& out) {
    for (int i = 0; i < kTriggerCount; ++i) {
        if (name != kTriggerNames[i]) continue;
        out = static_cast<TriggerKind>(i);
        return true;
    }
    return false;
}

bool triggerHasHeight(TriggerKind kind) { return kind == TriggerKind::Climb || kind == TriggerKind::Descend; }

void TriggerWatch::update(double t, const FlightSignals& now) {
    // The clock went back: another flight, or a saved one loaded.
    if (started_ && t < time_) reset();
    std::fill(fired_, fired_ + kTriggerCount, false);
    if (!started_) {
        started_ = true;
        phase_ = now.onGround ? Phase::Ground : Phase::Air;
        contactSince_ = airSince_ = t;
        taxiReady_ = now.onGround && now.groundSpeedKt < kTaxiKt;
        rollReady_ = now.onGround && now.groundSpeedKt < kRollKt;
        fromFt_ = now.heightFt;
    } else {
        fromFt_ = last_.heightFt;
        if (now.onGround != last_.onGround) contactSince_ = t;
        updatePhase(t, now);
        updateRoll(now);
        if (now.hasSystems && last_.hasSystems) {
            if (!now.onGround && now.gearDown != last_.gearDown) {
                fire(now.gearDown ? TriggerKind::GearDown : TriggerKind::GearUp);
            }
            if (now.onGround && now.parkingBrake && !last_.parkingBrake) fire(TriggerKind::ParkingBrake);
        }
    }
    if (now.hasSystems) updateRunway(t, now);
    time_ = t;
    last_ = now;
}

void TriggerWatch::updatePhase(double t, const FlightSignals& now) {
    const double since = t - contactSince_;
    switch (phase_) {
        case Phase::Ground:
            if (now.onGround || since < kLiftoffSec) return;
            break;
        case Phase::Landed:
            if (now.onGround) {
                if (since >= kSettledSec) phase_ = Phase::Ground;
                return;
            }
            if (since < kSettledSec) return;  // a bounce, so far
            break;
        case Phase::Air:
            if (!now.onGround) return;
            // `contactSince_` is this contact: the flight began when the phase did.
            if (t - airSince_ >= kSettledSec) {
                fire(TriggerKind::Touchdown);
                landed_ = true;
            }
            phase_ = Phase::Landed;
            return;
    }
    phase_ = Phase::Air;
    airSince_ = contactSince_;
    fire(TriggerKind::Liftoff);
    if (!rotated_) fire(TriggerKind::Rotation);
    rotated_ = false;
    landed_ = false;
    usedRunway_ = false;
}

void TriggerWatch::updateRoll(const FlightSignals& now) {
    if (phase_ == Phase::Air) {
        taxiReady_ = rollReady_ = rolling_ = false;
        return;
    }
    if (!now.onGround) return;
    if (now.groundSpeedKt < kTaxiResetKt) taxiReady_ = true;
    if (now.groundSpeedKt < kRollResetKt) rollReady_ = true;
    if (taxiReady_ && now.groundSpeedKt >= kTaxiKt) {
        taxiReady_ = false;
        fire(TriggerKind::Taxi);
    }
    if (rollReady_ && now.groundSpeedKt >= kRollKt) {
        rollReady_ = false;
        fire(TriggerKind::TakeoffRoll);
    }
    // The nose against its lowest in this roll: a tail wheel starts nose up, and lifts its tail first.
    if (phase_ != Phase::Ground || now.groundSpeedKt < kRollKt) {
        rolling_ = rotated_ = false;
        return;
    }
    lowestPitch_ = rolling_ ? std::min(lowestPitch_, now.pitchDeg) : now.pitchDeg;
    rolling_ = true;
    if (!rotated_ && now.pitchDeg >= lowestPitch_ + kRotationDeg) {
        rotated_ = true;
        fire(TriggerKind::Rotation);
    }
}

void TriggerWatch::updateRunway(double t, const FlightSignals& now) {
    if (!now.onGround) {
        offRunway_ = false;
        return;
    }
    if (now.onRunway) {
        offRunway_ = false;
        if (landed_ || now.groundSpeedKt >= kRollKt) usedRunway_ = true;
        return;
    }
    if (!usedRunway_) return;
    if (!offRunway_) {
        offRunway_ = true;
        offRunwaySince_ = t;
    }
    if (t - offRunwaySince_ < kVacatedSec) return;
    fire(TriggerKind::RunwayVacated);
    usedRunway_ = landed_ = offRunway_ = false;
}

bool TriggerWatch::fires(const Trigger& trigger) const {
    switch (trigger.kind) {
        case TriggerKind::Climb:
            return started_ && fromFt_ < trigger.heightFt && last_.heightFt >= trigger.heightFt;
        case TriggerKind::Descend:
            return started_ && fromFt_ > trigger.heightFt && last_.heightFt <= trigger.heightFt;
        default:
            return fired_[static_cast<int>(trigger.kind)];
    }
}

}  // namespace sd
