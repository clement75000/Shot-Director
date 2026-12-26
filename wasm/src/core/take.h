// A take, as the runtime plays it. Mirrors packages/take-format/src/schema.ts (version 6): the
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

/** A place in the world. */
struct WorldPoint {
    double latitude = 0;
    double longitude = 0;
    double altitude = 0;  // metres above mean sea level
};

enum class Ease { Linear, InOut, In, Out };
enum class ShotKind { Orbit, Path, Fixed, World, View };
enum class LookKind { Target, Direction };

/** `CAMERA VIEW TYPE AND INDEX:0` values (MSFS camera variables). */
enum class ViewType { Pilot = 1, Instrument = 2, Quickview = 3, ExternalQuickview = 4, Fixed = 5 };
/** The format's name of a view type (`pilot`, `instrument`, `quickview`, `externalQuickview`, `fixed`). */
const char* viewTypeName(ViewType type);

struct Look {
    LookKind kind = LookKind::Target;
    Vec3 point;          // target, aircraft frame
    double leadSec = 0;  // target
    double pitch = 0;    // direction
    double heading = 0;  // direction: from the aircraft's heading, or true for a world shot
};

struct Anchor {
    bool hasAhead = false;
    double ahead = 0;
    double aheadSec = 0;
    double side = 0;
    double up = 0;
    bool aboveGround = false;
};

/** Named points of interest (schema.ts, POINT_NAMES): engine1 to engine4, then the gear. */
constexpr int kEngineCount = 4;
constexpr int kGearNose = 4;
constexpr int kGearLeft = 5;
constexpr int kGearRight = 6;
constexpr int kPointCount = 7;
extern const char* const kPointNames[kPointCount];
/** The index of a point's name, or -1. */
int pointIndex(const std::string& name);

/** Where an aircraft's points of interest are, metres in the aircraft frame. */
struct Points {
    bool has[kPointCount] = {};
    Vec3 at[kPointCount];
};

struct Shot {
    ShotKind kind = ShotKind::Orbit;
    double durationSec = 0;
    Ease ease = Ease::InOut;
    Look look;
    bool level = false;  // orbit and path (version 6): a straight horizon, instead of riding along
    // orbit
    double radius = 0, height = 0, fromDeg = 0, toDeg = 0;
    // path
    std::vector<Vec3> keys;
    bool fromGround = false;
    int near = -1;  // a point of interest (kPointNames), or -1
    // fixed
    Anchor anchor;
    // world (version 6)
    WorldPoint at;
    double rangeM = 0;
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
    std::vector<std::string> aircraft;  // ATC MODEL codes; empty: any aircraft
};

enum class ScaleBy { None, Wingspan, Length };

struct Fit {
    double wingspanM = 35.8;
    double lengthM = 37.6;
    double noseM = 17.5;  // ahead of the reference point
    ScaleBy scaleBy = ScaleBy::Wingspan;
    Points points;  // version 3
};

/** Where version 1 takes put the nose, as a fraction of the length (document.ts, V1_NOSE_FRACTION). */
constexpr double kV1NoseFraction = 0.465;

struct Take {
    std::string id;
    std::string title;
    When when;
    Fit fit;
    bool holds = false;
    std::vector<Shot> shots;
};

/** Reads a take (format `shot-director/take`, versions 1 to 6). On failure, `error` says why. */
bool parseTake(const JsonValue& value, Take& out, std::string& error);

/** An aircraft type code from ATC MODEL, translated (`A20N`) or not (`TT:ATCCOM.AC_MODEL_A20N.0.text`). */
std::string aircraftModel(const std::string& raw);

/**
 * Why a take does not fit this aircraft or what it is doing now (empty when it does). `position` is
 * where the aircraft is, or null when unknown.
 */
std::string takeMismatch(const Take& take, bool onGround, double groundSpeedKt, const std::string& model,
                         const WorldPoint* position = nullptr);

}  // namespace sd
