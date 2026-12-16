// The camera evaluator: a C++ port of packages/take-format/src/evaluator.ts and geometry.ts,
// operation for operation. The golden vectors (wasm/tests/golden/vectors.json, generated from the
// TypeScript) keep both in step: change them together.
#pragma once

#include <vector>

#include "take.h"

namespace sd {

constexpr double kMinAboveGroundM = 1.5;
constexpr double kDefaultMaxDistanceM = 55.0;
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
};

struct WorldPoint {
    double latitude = 0;
    double longitude = 0;
    double altitude = 0;
};

/** The shape of the aircraft flown now, as far as it is known (the module measures it). */
struct AircraftSize {
    double wingspanM = 0;  // 0: unknown
    double lengthM = 0;    // 0: unknown
    bool hasNose = false;
    double noseM = 0;  // ahead of the reference point
    Points points;     // its engines, as the module reads them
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
    enum class Kind { None, Camera, View };
    Kind kind = Kind::None;
    int shot = -1;
    Vec3 position;  // aircraft frame, from the reference point
    double pitch = 0;
    double heading = 0;
    ViewType viewType = ViewType::Pilot;
    int viewIndex = 0;
};

// Geometry (geometry.ts)
double wrap180(double deg);
WorldPoint toWorld(const Pose& pose, const Vec3& p);
Vec3 toAircraft(const Pose& pose, const WorldPoint& p);
void lookAt(const Vec3& from, const Vec3& to, double& pitch, double& heading);
Vec3 spline(const std::vector<Vec3>& keys, double u);

FitTransform fitTo(const Fit& fit, bool hasAircraft, const AircraftSize& aircraft);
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
    double duration_ = 0;
    std::vector<double> durations_;
    std::vector<char> anchorSet_;
    std::vector<char> anchorValid_;
    std::vector<WorldPoint> anchors_;

    /** A key or look target of `shot` on the aircraft flown now (evaluator.ts, shotMapping). */
    Vec3 map(const Shot& shot, const Vec3& p, bool keepY) const;
};

}  // namespace sd
