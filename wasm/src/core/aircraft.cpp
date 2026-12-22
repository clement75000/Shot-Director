#include "aircraft.h"

#include <algorithm>
#include <cmath>

#include "gear_table.generated.h"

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

/** How close the wingspan and each axis of the first engine must be to a known aircraft's. */
constexpr double kGearMatchM = 0.05;

// Where the wheels usually are, from the files of MSFS 2020's aircraft (gear-table.ts). The main
// legs stand just behind the centre of gravity, so near the reference point, on a nose wheel
// (0.02–0.11 of the length), and just ahead of it on a tail wheel (0–0.15).
constexpr double kMainOutOfSpan = 0.115;      // 0.076–0.16
constexpr double kMainAftJet = 0.09;          // 0.08–0.11, the F/A-18 0.17
constexpr double kMainAftPropeller = 0.05;    // 0.021–0.066
constexpr double kMainAheadTailDragger = 0.06;
constexpr double kNoseWheelBehindNose = 0.15;  // 0.09–0.26 of the length
/** The reference point stands a little higher than the centre of gravity (1.0–1.2 times). */
constexpr double kWheelsBelowOverCgHeight = 1.07;

AircraftGear symmetric(const Vec3& right) {
    AircraftGear gear;
    gear.known = true;
    gear.right = right;
    gear.left = Vec3{-right.x, right.y, right.z};
    return gear;
}

bool sameAircraft(const KnownGear& k, const AircraftReadings& r) {
    const Vec3& e = r.engines[0];
    return std::fabs(k.wingspanM - r.wingspanM) < kGearMatchM && std::fabs(k.engine1.x - e.x) < kGearMatchM &&
           std::fabs(k.engine1.y - e.y) < kGearMatchM && std::fabs(k.engine1.z - e.z) < kGearMatchM;
}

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

AircraftGear findGear(const AircraftReadings& r, const AircraftShape& shape) {
    if (!(r.wingspanM > 0) || r.engines.empty()) return AircraftGear{};
    const KnownGear* known = nullptr;
    for (const KnownGear& k : kKnownGear) {
        if (!sameAircraft(k, r)) continue;
        // The XCub and the NXCub differ only by their third wheel: IS TAIL DRAGGER tells them apart.
        if (!known || (r.hasStance && k.hasNose != r.tailDragger)) known = &k;
    }
    if (known) {
        AircraftGear gear = symmetric(known->right);
        gear.hasNose = known->hasNose;
        gear.nose = known->nose;
        return gear;
    }

    const bool jet = r.engineType == static_cast<int>(EngineType::Jet);
    const bool propeller = r.engineType == static_cast<int>(EngineType::Piston) ||
                           r.engineType == static_cast<int>(EngineType::Turboprop);
    if (!(jet || propeller) || !r.hasStance || !(r.cgHeightM > 0) || !(shape.lengthM > 0) || !shape.hasNose)
        return AircraftGear{};
    const double y = -kWheelsBelowOverCgHeight * r.cgHeightM;
    const double z = r.tailDragger ? kMainAheadTailDragger : -(jet ? kMainAftJet : kMainAftPropeller);
    AircraftGear gear = symmetric(Vec3{kMainOutOfSpan * r.wingspanM, y, z * shape.lengthM});
    gear.estimated = true;
    if (!r.tailDragger) {
        gear.hasNose = true;
        gear.nose = Vec3{0, y, shape.noseM - kNoseWheelBehindNose * shape.lengthM};
    }
    return gear;
}

}  // namespace sd
