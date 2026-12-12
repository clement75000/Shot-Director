// A take, as the runtime plays it. Mirrors packages/take-format/src/schema.ts (version 1): the
// panel validates files with that schema first; parseTake re-checks the limits that matter for
// safety and refuses anything else it cannot play.
#pragma once

#include <string>
#include <vector>

#include "json.h"

namespace sd {

struct Vec3 {
    double x = 0.0;
    double y = 0.0;
    double z = 0.0;
};

enum class Ease { Linear, InOut, In, Out };
enum class ShotKind { Orbit, Path, Fixed, View };
enum class LookKind { Target, Direction };

/** `CAMERA VIEW TYPE AND INDEX:0` values (MSFS camera variables). */
enum class ViewType { Pilot = 1, Instrument = 2, Quickview = 3, ExternalQuickview = 4, Fixed = 5 };

struct Look {
    LookKind kind = LookKind::Target;
    Vec3 point;          // target, aircraft frame
    double leadSec = 0;  // target
    double pitch = 0;    // direction
    double heading = 0;  // direction
};

struct Anchor {
    bool hasAhead = false;
    double ahead = 0;
    double aheadSec = 0;
    double side = 0;
    double up = 0;
    bool aboveGround = false;
};

struct Shot {
    ShotKind kind = ShotKind::Orbit;
    double durationSec = 0;
    Ease ease = Ease::InOut;
    Look look;
    // orbit
    double radius = 0, height = 0, fromDeg = 0, toDeg = 0;
    // path
    std::vector<Vec3> keys;
    bool fromGround = false;
    // fixed
    Anchor anchor;
    // view
    ViewType viewType = ViewType::Pilot;
    int viewIndex = 0;
};

struct When {
    int onGround = -1;  // -1 anywhere, 0 in flight only, 1 on the ground only
    bool hasMinGroundSpeed = false;
    double minGroundSpeedKt = 0;
    bool hasMaxGroundSpeed = false;
    double maxGroundSpeedKt = 0;
};

enum class ScaleBy { None, Wingspan, Length };

struct Fit {
    double wingspanM = 35.8;
    double lengthM = 37.6;
    ScaleBy scaleBy = ScaleBy::Wingspan;
};

struct Take {
    std::string id;
    std::string title;
    When when;
    Fit fit;
    bool holds = false;
    std::vector<Shot> shots;
};

/** Reads a take (format `shot-director/take`, version 1). On failure, `error` says why. */
bool parseTake(const JsonValue& value, Take& out, std::string& error);

/** Why the take does not fit what the aircraft is doing, or empty when it does. */
std::string takeMismatch(const Take& take, bool onGround, double groundSpeedKt);

}  // namespace sd
