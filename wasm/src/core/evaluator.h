// The camera evaluator: a C++ port of packages/take-format/src/evaluator.ts and geometry.ts,
// operation for operation. The golden vectors (wasm/tests/golden/vectors.json, generated from the
// TypeScript) keep both in step: change them together.
#pragma once

#include <vector>

#include "take.h"

namespace sd {

constexpr double kMinAboveGroundM = 1.5;
constexpr double kDefaultMaxDistanceM = 55.0;
constexpr double kFitScaleMin = 0.25;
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

struct AircraftSize {
    double wingspanM = 0;  // 0: unknown
    double lengthM = 0;    // 0: unknown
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

double fitScale(const Fit& fit, bool hasAircraft, const AircraftSize& aircraft);
double shotDurationSec(const Take& take, const Shot& shot, bool hasHold, double holdSec);

class Run {
public:
    Run(const Take& take, const RunOptions& options);
    double durationSec() const { return duration_; }
    double scale() const { return scale_; }
    const Take& take() const { return take_; }
    /** The frame `elapsedSec` into the take (Kind::None once it is over). Call in time order. */
    Frame frame(double elapsedSec, const Pose& pose);

private:
    Take take_;
    RunOptions options_;
    double scale_ = 1;
    double duration_ = 0;
    std::vector<double> durations_;
    std::vector<char> anchorSet_;
    std::vector<char> anchorValid_;
    std::vector<WorldPoint> anchors_;
};

}  // namespace sd
