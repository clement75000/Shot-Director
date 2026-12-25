// The camera evaluator: a C++ port of packages/take-format/src/evaluator.ts and geometry.ts,
// operation for operation. The golden vectors (wasm/tests/golden/vectors.json, generated from the
// TypeScript) keep both in step: change them together.
#pragma once

#include <vector>

#include "take.h"

namespace sd {

constexpr double kMinAboveGroundM = 1.5;
constexpr double kDefaultMaxDistanceM = 55.0;
// A fixed camera starts within this share of its range (evaluator.ts, FIXED_START_OF_RANGE).
constexpr double kFixedStartOfRange = 0.9;
// The aircraft's outline, which a fixed camera may not enter (evaluator.ts, OUTLINE_MARGIN_M…).
constexpr double kOutlineMarginM = 1.0;
constexpr double kOutlineHeightOfLength = 0.2;
constexpr double kMinOutlineHeightM = 2.0;
constexpr double kFuselageRadiusOfSpan = 0.06;
constexpr double kMinFuselageRadiusM = 0.6;
constexpr double kWingFromTailOfLength = 0.25;
constexpr double kWingFromNoseOfLength = 0.3;
constexpr double kTailplaneOfSpan = 0.2;
constexpr double kTailplaneOfLength = 0.2;
constexpr double kFitScaleMin = 0.1;
constexpr double kFitScaleMax = 4.0;
constexpr double kHoldMinSec = 2.0;
constexpr double kHoldMaxSec = 30.0;

struct Pose {
    double latitude = 0;   // degrees
    double longitude = 0;  // degrees
    double altitude = 0;   // metres MSL
    double altitudeAboveGround = 0;  // metres
    double heading = 0;    // degrees true
    double groundSpeedKt = 0;
    double pitch = 0;      // degrees, nose up
    double bank = 0;       // degrees, right wing down
};

/** The shape of the aircraft flown now, as far as it is known (the module measures it). */
struct AircraftSize {
    double wingspanM = 0;  // 0: unknown
    double lengthM = 0;    // 0: unknown
    bool hasNose = false;
    double noseM = 0;  // ahead of the reference point
    Points points;     // its engines and gear, as the module knows them
};

/** The aircraft flown now: fuselage, wing band and tailplane, as boxes (evaluator.ts, Outline). */
struct Outline {
    double spanM = 0;
    double lengthM = 0;
    double noseM = 0;
    double halfHeightM = 0;
};

/** How a take's positions map onto the aircraft flown now: {x·x, y·y, z·z + shiftZ} (evaluator.ts, Fit). */
struct FitTransform {
    double x = 1;
    double y = 1;
    double z = 1;
    double shiftZ = 0;
};

struct RunOptions {
    bool hasHold = false;
    double holdSec = 0;
    bool hasAircraft = false;
    AircraftSize aircraft;
    double maxDistanceM = kDefaultMaxDistanceM;
    double minAboveGroundM = kMinAboveGroundM;
};

struct Frame {
    // TooClose: a fixed or world camera the aircraft reaches (6DOF has no collision); the take ends.
    // Passed: a fixed camera the aircraft has gone past and out of its range, or a world
    // camera whose range it has left: the shot is over.
    // OutOfRange: a world camera that starts with the aircraft out of its range.
    enum class Kind { None, Camera, View, TooClose, Passed, OutOfRange };
    Kind kind = Kind::None;
    int shot = -1;
    Vec3 position;  // aircraft frame, from the reference point
    double pitch = 0;  // in the aircraft's own axes, like the position: heading, pitch, then bank
    double bank = 0;   // right side down: 0 unless the shot keeps its horizon straight
    double heading = 0;
    ViewType viewType = ViewType::Pilot;
    int viewIndex = 0;
};

// Geometry (geometry.ts)
double wrap180(double deg);
WorldPoint toWorld(const Pose& pose, const Vec3& p);
Vec3 toAircraft(const Pose& pose, const WorldPoint& p);
Vec3 levelToBody(const Pose& pose, const Vec3& v);
Vec3 bodyToLevel(const Pose& pose, const Vec3& v);
/** The attitude, in the aircraft's own axes, of a camera with a straight horizon (geometry.ts). */
void levelAttitude(const Pose& pose, double levelPitch, double levelHeading, double& pitch, double& bank,
                   double& heading);
/** Metres between two places. For short distances: the earth is taken as flat between them. */
double distanceBetween(const WorldPoint& a, const WorldPoint& b);
void lookAt(const Vec3& from, const Vec3& to, double& pitch, double& heading);
Vec3 spline(const std::vector<Vec3>& keys, double u);

FitTransform fitTo(const Fit& fit, bool hasAircraft, const AircraftSize& aircraft);
/** The flown aircraft's outline: what the module measured, else the take's own aircraft fitted. */
Outline aircraftOutline(const Fit& fit, const FitTransform& f, bool hasAircraft, const AircraftSize& aircraft);
/** Whether `p` (the aircraft's own axes) is within the margin of the outline. */
bool insideOutline(const Vec3& p, const Outline& o);
double shotDurationSec(const Take& take, const Shot& shot, bool hasHold, double holdSec);

class Run {
public:
    Run(const Take& take, const RunOptions& options);
    double durationSec() const { return duration_; }
    /** The wingspan ratio (1 when the take plays as made). */
    double scale() const { return fit_.x; }
    const FitTransform& fit() const { return fit_; }
    const Take& take() const { return take_; }
    const RunOptions& options() const { return options_; }
    /** The frame `elapsedSec` into the take (Kind::None once it is over). Call in time order. */
    Frame frame(double elapsedSec, const Pose& pose);

private:
    Take take_;
    RunOptions options_;
    FitTransform fit_;
    Outline outline_;
    double duration_ = 0;
    std::vector<double> durations_;
    std::vector<char> anchorSet_;
    std::vector<char> anchorValid_;
    // The fixed shots that had the camera behind the aircraft, and the world shots that had the
    // aircraft, in their range.
    std::vector<char> passed_;
    std::vector<WorldPoint> anchors_;
    // How far away the aircraft may be from each fixed shot's camera (evaluator.ts, FixedAnchor).
    std::vector<double> ranges_;

    /** Whether a path is `near` a point of interest that both aircraft have (evaluator.ts, nearPoint). */
    bool hasNear(const Shot& shot) const;
    /** A key or look target of `shot` on the aircraft flown now (evaluator.ts, shotMapping). */
    Vec3 map(const Shot& shot, const Vec3& p, bool keepY) const;
};

}  // namespace sd
