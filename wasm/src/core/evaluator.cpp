#include "evaluator.h"

#include <algorithm>
#include <cmath>

namespace sd {

namespace {

constexpr double kPi = 3.14159265358979323846;
constexpr double kEarthRadiusM = 6371000.0;
constexpr double kRad = kPi / 180.0;
constexpr double kKt = 0.514444;

double clamp(double v, double lo, double hi) { return std::min(hi, std::max(lo, v)); }
double lerp(double a, double b, double t) { return a + (b - a) * t; }

double ease(Ease e, double t) {
    switch (e) {
        case Ease::Linear: return t;
        case Ease::InOut: return 0.5 - 0.5 * std::cos(kPi * t);
        case Ease::In: return 1 - std::cos((kPi * t) / 2);
        case Ease::Out: return std::sin((kPi * t) / 2);
    }
    return t;
}

Vec3 scaled(const Vec3& p, double s, bool keepY) { return Vec3{p.x * s, keepY ? p.y : p.y * s, p.z * s}; }

}  // namespace

double wrap180(double deg) { return std::fmod(std::fmod(deg + 180, 360) + 360, 360) - 180; }

WorldPoint toWorld(const Pose& pose, const Vec3& p) {
    const double h = pose.heading * kRad;
    const double north = p.z * std::cos(h) - p.x * std::sin(h);
    const double east = p.z * std::sin(h) + p.x * std::cos(h);
    return WorldPoint{
        pose.latitude + north / kEarthRadiusM / kRad,
        pose.longitude + east / (kEarthRadiusM * std::cos(pose.latitude * kRad)) / kRad,
        pose.altitude + p.y,
    };
}

Vec3 toAircraft(const Pose& pose, const WorldPoint& p) {
    const double north = (p.latitude - pose.latitude) * kRad * kEarthRadiusM;
    const double east = (p.longitude - pose.longitude) * kRad * kEarthRadiusM * std::cos(pose.latitude * kRad);
    const double h = pose.heading * kRad;
    return Vec3{
        east * std::cos(h) - north * std::sin(h),
        p.altitude - pose.altitude,
        east * std::sin(h) + north * std::cos(h),
    };
}

void lookAt(const Vec3& from, const Vec3& to, double& pitch, double& heading) {
    const double dx = to.x - from.x;
    const double dy = to.y - from.y;
    const double dz = to.z - from.z;
    pitch = std::atan2(dy, std::hypot(dx, dz)) / kRad;
    heading = wrap180(std::atan2(dx, dz) / kRad);
}

Vec3 spline(const std::vector<Vec3>& keys, double u) {
    const int n = static_cast<int>(keys.size()) - 1;
    const double f = std::min(std::max(u, 0.0) * n, n - 1e-9);
    const int i = static_cast<int>(std::floor(f));
    const double t = f - i;
    auto at = [&](int k) -> const Vec3& { return keys[static_cast<size_t>(std::min(n, std::max(0, k)))]; };
    const Vec3& p0 = at(i - 1);
    const Vec3& p1 = at(i);
    const Vec3& p2 = at(i + 1);
    const Vec3& p3 = at(i + 2);
    auto axis = [&](double a0, double a1, double a2, double a3) {
        return 0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t +
                      (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
    };
    return Vec3{axis(p0.x, p1.x, p2.x, p3.x), axis(p0.y, p1.y, p2.y, p3.y), axis(p0.z, p1.z, p2.z, p3.z)};
}

double fitScale(const Fit& fit, bool hasAircraft, const AircraftSize& aircraft) {
    if (!hasAircraft || fit.scaleBy == ScaleBy::None || !(aircraft.wingspanM > 0)) return 1;
    const double ratio = (fit.scaleBy == ScaleBy::Length && aircraft.lengthM > 0)
                             ? aircraft.lengthM / fit.lengthM
                             : aircraft.wingspanM / fit.wingspanM;
    return clamp(ratio, kFitScaleMin, kFitScaleMax);
}

double shotDurationSec(const Take& take, const Shot& shot, bool hasHold, double holdSec) {
    if (!take.holds || !hasHold) return shot.durationSec;
    return clamp(holdSec, kHoldMinSec, kHoldMaxSec);
}

Run::Run(const Take& take, const RunOptions& options) : take_(take), options_(options) {
    scale_ = fitScale(take_.fit, options_.hasAircraft, options_.aircraft);
    for (const Shot& shot : take_.shots) {
        durations_.push_back(shotDurationSec(take_, shot, options_.hasHold, options_.holdSec));
    }
    for (double d : durations_) duration_ += d;
    anchorSet_.assign(take_.shots.size(), 0);
    anchorValid_.assign(take_.shots.size(), 0);
    anchors_.assign(take_.shots.size(), WorldPoint{});
}

Frame Run::frame(double elapsedSec, const Pose& pose) {
    Frame out;
    if (elapsedSec >= duration_ || elapsedSec < 0 || take_.shots.empty()) return out;
    double startSec = 0;
    size_t index = 0;
    for (; index + 1 < take_.shots.size(); ++index) {
        const double length = durations_[index];
        if (elapsedSec < startSec + length) break;
        startSec += length;
    }
    const Shot& shot = take_.shots[index];
    const double shotSec = durations_[index];
    out.shot = static_cast<int>(index);
    if (shot.kind == ShotKind::View) {
        out.kind = Frame::Kind::View;
        out.viewType = shot.viewType;
        out.viewIndex = shot.viewIndex;
        return out;
    }
    const double s = scale_;
    if (!anchorSet_[index]) {
        anchorSet_[index] = 1;
        if (shot.kind == ShotKind::Fixed) {
            const Anchor& a = shot.anchor;
            const double distance = a.hasAhead ? a.ahead * s : pose.groundSpeedKt * kKt * a.aheadSec;
            const double height = a.aboveGround ? a.up - pose.altitudeAboveGround : a.up * s;
            anchors_[index] = toWorld(pose, Vec3{a.side * s, height, distance});
            anchorValid_[index] = 1;
        }
    }
    const double u = ease(shot.ease, std::min(1.0, (elapsedSec - startSec) / shotSec));
    Vec3 raw;
    switch (shot.kind) {
        case ShotKind::Orbit: {
            const double a = lerp(shot.fromDeg, shot.toDeg, u) * kRad;
            const double r = shot.radius * s;
            raw = Vec3{r * std::sin(a), shot.height * s, r * std::cos(a)};
            break;
        }
        case ShotKind::Path:
            raw = scaled(spline(shot.keys, u), s, shot.fromGround);
            break;
        case ShotKind::Fixed:
            raw = anchorValid_[index] ? toAircraft(pose, anchors_[index]) : Vec3{};
            break;
        case ShotKind::View:
            break;
    }
    if (shot.kind == ShotKind::Fixed && std::hypot(raw.x, raw.y, raw.z) > options_.maxDistanceM) return Frame{};
    const double ground = (shot.kind == ShotKind::Path && shot.fromGround) ? -pose.altitudeAboveGround : 0;
    const double floor = -pose.altitudeAboveGround + options_.minAboveGroundM;
    out.kind = Frame::Kind::Camera;
    out.position = Vec3{raw.x, std::max(raw.y + ground, floor), raw.z};
    if (shot.look.kind == LookKind::Direction) {
        out.pitch = shot.look.pitch;
        out.heading = shot.look.heading;
        return out;
    }
    const Vec3 t = scaled(shot.look.point, s, false);
    const double lead = shot.look.leadSec * pose.groundSpeedKt * kKt;
    lookAt(out.position, Vec3{t.x, t.y + ground, t.z + lead}, out.pitch, out.heading);
    return out;
}

}  // namespace sd
