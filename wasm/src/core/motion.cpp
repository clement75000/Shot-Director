#include "motion.h"

#include <cmath>

namespace sd {
namespace {

/** Longer without a frame: loading, a menu or a pause. */
constexpr double kGapSec = 0.5;
/** The same simulator time for this long is a pause; for less, a frame the simulator sent twice. */
constexpr double kPauseSec = 0.1;
/** Faster than any aircraft here: it was moved, not flown. */
constexpr double kJumpMps = 1500;
/** The rates come from the last two steps: one alone is noisier, more would lag behind a turn. */
constexpr std::size_t kRateSteps = 2;
/** Frames before the real time tells the next step; until then it is taken to be like the others. */
constexpr std::size_t kEnough = 6;

}  // namespace

void Motion::clear() {
    count_ = 0;
    paused_ = false;
}

void Motion::add(double simTimeSec, double clockSec, const Pose& pose) {
    if (count_ > 0) {
        const Sample& last = samples_[count_ - 1];
        const double dt = simTimeSec - last.sec;
        paused_ = dt == 0 && clockSec - last.clock > kPauseSec;
        if (dt == 0) return;
        const double moved = distanceBetween(WorldPoint{last.pose.latitude, last.pose.longitude, last.pose.altitude},
                                             WorldPoint{pose.latitude, pose.longitude, pose.altitude});
        if (dt < 0 || dt > kGapSec || clockSec - last.clock > kGapSec || moved > kJumpMps * dt) clear();
    }
    if (count_ == kSamples) {
        for (std::size_t i = 1; i < kSamples; ++i) samples_[i - 1] = samples_[i];
        --count_;
    }
    Sample& s = samples_[count_++];
    s.sec = simTimeSec;
    s.clock = clockSec;
    s.pose = pose;
}

// Found live (spike S17): the simulator's time follows real time, two frames late. The time it will
// have on the next frame is the real time of the frame before this one, plus a constant. Frames take
// 25 to 40 ms when they are uneven, so "as long as the others" would miss by centimetres.
double Motion::nextStepSec() const {
    if (count_ <= kRateSteps) return 0;
    const Sample& now = samples_[count_ - 1];
    const double simSec = now.sec - samples_[0].sec;
    const double realSec = now.clock - samples_[0].clock;
    const double mean = simSec / static_cast<double>(count_ - 1);
    if (count_ < kEnough || !(realSec > 0)) return mean;
    // The simulation speed: 1, or a power of two (x2, x4, x1/2).
    const double speed = std::exp2(std::round(std::log2(simSec / realSec)));
    // The constant: the middle of what it was over the history (sorted as it goes).
    std::array<double, kSamples> constant{};
    std::size_t n = 0;
    for (std::size_t i = 1; i + 1 < count_; ++i) {
        const double c = samples_[i + 1].sec - speed * samples_[i - 1].clock;
        std::size_t at = n++;
        for (; at > 0 && constant[at - 1] > c; --at) constant[at] = constant[at - 1];
        constant[at] = c;
    }
    const double middle = (constant[(n - 1) / 2] + constant[n / 2]) / 2;
    const double step = speed * samples_[count_ - 2].clock + middle - now.sec;
    // A hitch in the clock: better the usual step than a wild one.
    return step > mean * 0.4 && step < mean * 2.5 ? step : mean;
}

Pose Motion::next() const {
    if (count_ == 0) return Pose{};
    const Sample& now = samples_[count_ - 1];
    const double step = nextStepSec();
    if (paused_ || !(step > 0)) return now.pose;
    const Sample& before = samples_[count_ - 1 - kRateSteps];
    const double f = step / (now.sec - before.sec);
    const auto ahead = [f](double was, double is) { return is + (is - was) * f; };
    const auto turned = [f](double was, double is) { return wrap180(is + wrap180(is - was) * f); };
    Pose p = now.pose;
    p.latitude = ahead(before.pose.latitude, p.latitude);
    p.longitude = turned(before.pose.longitude, p.longitude);
    p.altitude = ahead(before.pose.altitude, p.altitude);
    p.altitudeAboveGround = ahead(before.pose.altitudeAboveGround, p.altitudeAboveGround);
    p.heading = std::fmod(turned(before.pose.heading, p.heading) + 360, 360);
    p.pitch = ahead(before.pose.pitch, p.pitch);
    p.bank = turned(before.pose.bank, p.bank);
    return p;
}

}  // namespace sd
