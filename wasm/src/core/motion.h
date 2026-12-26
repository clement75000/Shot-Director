// Where the aircraft will be on the next frame, from how it moved over the last ones.
//
// The simulator takes a camera relative to the aircraft and draws it one frame later, when the
// aircraft has moved on: a camera meant to stay at a place in the world shook (ADR-0010).
#pragma once

#include <array>
#include <cstddef>

#include "evaluator.h"

namespace sd {

class Motion {
public:
    /**
     * The aircraft at a simulator time, once per frame, and the real time it was read. A jump or a gap
     * starts the history again.
     */
    void add(double simTimeSec, double clockSec, const Pose& pose);
    /** The aircraft on the next frame; the last pose as it is while paused or the history is short. */
    Pose next() const;
    /** How long the simulator's next step will be; 0 while the history is short. */
    double nextStepSec() const;
    void clear();

private:
    struct Sample {
        double sec = 0;
        double clock = 0;
        Pose pose;
    };
    static constexpr std::size_t kSamples = 14;
    /** Oldest first. */
    std::array<Sample, kSamples> samples_{};
    std::size_t count_ = 0;
    bool paused_ = false;
};

}  // namespace sd
