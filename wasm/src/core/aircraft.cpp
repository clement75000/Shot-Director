#include "aircraft.h"

#include <algorithm>
#include <cmath>

namespace sd {

namespace {

/**
 * A propeller's spinner sticks out this far ahead of the engine's position (the C172's, measured
 * with Measure in MSFS 2020: engine at 2.07 m, spinner tip at 2.8 m).
 */
constexpr double kSpinnerM = 0.7;
/** An engine this close to the centreline is the nose engine (when it is ahead of the cockpit). */
constexpr double kCentrelineM = 0.5;

}  // namespace

double lengthOverSpan(int engineType) {
    // Measured on the simulator's aircraft: jets 0.9–1.35 (A320 1.05), turboprops 0.8–0.84,
    // pistons 0.63–0.89 (C172 0.75), gliders 0.37–0.43.
    switch (engineType) {
        case static_cast<int>(EngineType::Jet): return 1.05;
        case static_cast<int>(EngineType::Turboprop): return 0.82;
        case static_cast<int>(EngineType::Piston): return 0.75;
        case static_cast<int>(EngineType::None): return 0.4;
        default: return 0.9;
    }
}

AircraftShape estimateShape(const AircraftReadings& r) {
    AircraftShape shape;
    if (!(r.wingspanM > 0)) return shape;
    shape.lengthM = r.wingspanM * lengthOverSpan(r.engineType);
    if (!r.hasEyepoint) return shape;
    // The cockpit is close behind the nose: 1 m on a light aircraft, 2.5 m on an A320.
    double nose = r.eyepoint.z + std::min(3.0, std::max(1.0, 0.07 * r.wingspanM));
    for (const Vec3& e : r.engines) {
        if (std::fabs(e.x) < kCentrelineM && e.z > r.eyepoint.z) nose = std::max(nose, e.z + kSpinnerM);
    }
    shape.hasNose = true;
    shape.noseM = nose;
    return shape;
}

}  // namespace sd
