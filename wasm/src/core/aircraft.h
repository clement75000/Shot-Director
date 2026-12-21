// The shape of the aircraft flown now, estimated from what SimConnect tells about it, so a take
// made on one aircraft fits any other (docs/architecture.md, "Fitting any aircraft").
#pragma once

#include <vector>

#include "take.h"

namespace sd {

/** SimConnect's ENGINE TYPE. */
enum class EngineType { Piston = 0, Jet = 1, None = 2, HeloTurbine = 3, Unsupported = 4, Turboprop = 5 };

/** What the simulator says about the aircraft. Positions are metres from its reference point. */
struct AircraftReadings {
    double wingspanM = 0;  // WING SPAN; 0: unknown
    int engineType = -1;   // ENGINE TYPE; -1: unknown
    bool hasEyepoint = false;
    Vec3 eyepoint;                // EYEPOINT POSITION
    std::vector<Vec3> engines;    // STRUCT ENGINE POSITION:1…n
    bool hasStance = false;       // the two below have been read
    bool tailDragger = false;     // IS TAIL DRAGGER
    double cgHeightM = 0;         // STATIC CG TO GROUND
};

struct AircraftShape {
    double lengthM = 0;  // 0: unknown
    bool hasNose = false;
    double noseM = 0;  // ahead of the reference point
};

/** Where the wheels touch the ground, gear down: metres from the reference point. */
struct AircraftGear {
    bool known = false;  // `left` and `right`
    bool hasNose = false;
    Vec3 nose;
    Vec3 left;
    Vec3 right;
    bool estimated = false;
};

/** Length over wingspan of the usual aircraft of each engine type (MSFS's own aircraft). */
double lengthOverSpan(int engineType);

/**
 * The length: the wingspan times what is usual for the engine type. The nose: just ahead of a
 * propeller on the centreline ahead of the cockpit, otherwise 0.42 of the length ahead of the
 * reference point. The shape waits for the eyepoint, read with the engines.
 */
AircraftShape estimateShape(const AircraftReadings& readings);

/**
 * The landing gear, which MSFS 2020 doesn't give (its contact points read as zeros). For the
 * simulator's own aircraft, told by their wingspan and first engine, it comes from their files
 * (gear_table.generated.h). For others it is estimated from `shape`, the one takes fit. Unknown for
 * what has no such gear (gliders, helicopters) or until the readings are in.
 */
AircraftGear findGear(const AircraftReadings& readings, const AircraftShape& shape);

}  // namespace sd
