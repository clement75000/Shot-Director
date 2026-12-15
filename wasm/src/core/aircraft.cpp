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
/**
 * Without a propeller in the nose, the nose is this share of the length ahead of the reference
 * point. Measured with Measure in MSFS 2020 (2026-12-15): A320neo 16.3 of 40.1 m (0.41), 747-8i
 * 30.3 of 72.7 m, CJ4 6.7 of 16.0 m (0.42), TBM 930 4.3 of 10.1 m (0.43); then, as a check, the
 * 787-8 at 27.7 of 55.0 m (0.50), estimated 1.2 m short. The eyepoint says less: the 747's is
 * 10.5 m behind the nose, the CJ4's and the 787's are in the cabin, 11.7 m and 33.2 m behind it.
 */
constexpr double kNoseOverLength = 0.42;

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
    // A propeller on the centreline ahead of the cockpit is the nose: a C172 is shorter in front
    // than the share of its length says.
    bool propellerNose = false;
    double nose = 0;
    for (const Vec3& e : r.engines) {
        if (std::fabs(e.x) < kCentrelineM && e.z > r.eyepoint.z) {
            nose = propellerNose ? std::max(nose, e.z + kSpinnerM) : e.z + kSpinnerM;
            propellerNose = true;
        }
    }
    shape.hasNose = true;
    shape.noseM = propellerNose ? nose : kNoseOverLength * shape.lengthM;
    return shape;
}

}  // namespace sd
