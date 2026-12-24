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

Vec3 fitted(const Vec3& p, const FitTransform& f, bool keepY) {
    return Vec3{p.x * f.x, keepY ? p.y : p.y * f.y, p.z * f.z + f.shiftZ};
}

double ratio(double flown, double made) { return clamp(flown / made, kFitScaleMin, kFitScaleMax); }

/** Whether a shot is worked out level and keeps a straight horizon (evaluator.ts, isLevel). */
bool isLevel(const Shot& shot) {
    switch (shot.kind) {
        case ShotKind::Fixed:
        case ShotKind::World: return true;
        case ShotKind::Orbit: return shot.level;
        case ShotKind::Path: return shot.level || shot.fromGround;
        case ShotKind::View: return false;
    }
    return false;
}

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
    const double east = 
        wrap180(p.longitude - pose.longitude) * kRad * kEarthRadiusM * std::cos(pose.latitude * kRad);
    const double h = pose.heading * kRad;
    return Vec3{
        east * std::cos(h) - north * std::sin(h),
        p.altitude - pose.altitude,
        east * std::sin(h) + north * std::cos(h),
    };
}

// The simulator reads a 6DOF camera in the aircraft's axes, pitch and bank included, while a world
// point is worked out level, along the heading. Nose up 10 degrees, a camera the aircraft has
// rolled 30 m past would otherwise sit 5 m too low: under the ground, for a tailwheel aircraft.
Vec3 levelToBody(const Pose& pose, const Vec3& v) {
    const double t = pose.pitch * kRad;
    const double b = pose.bank * kRad;
    const double y = v.y * std::cos(t) - v.z * std::sin(t);  // undo the pitch
    const double z = v.y * std::sin(t) + v.z * std::cos(t);
    return Vec3{v.x * std::cos(b) - y * std::sin(b), v.x * std::sin(b) + y * std::cos(b), z};  // the bank
}

Vec3 bodyToLevel(const Pose& pose, const Vec3& v) {
    const double t = pose.pitch * kRad;
    const double b = pose.bank * kRad;
    const double up = -v.x * std::sin(b) + v.y * std::cos(b);  // undo the bank
    return Vec3{v.x * std::cos(b) + v.y * std::sin(b), up * std::cos(t) + v.z * std::sin(t),
                -up * std::sin(t) + v.z * std::cos(t)};
}

void levelAttitude(const Pose& pose, double levelPitch, double levelHeading, double& pitch, double& bank,
                   double& heading) {
    const double p = levelPitch * kRad;
    const double h = levelHeading * kRad;
    // The camera's forward and right axes, level, then in the aircraft's axes.
    const Vec3 f = levelToBody(pose, Vec3{std::sin(h) * std::cos(p), std::sin(p), std::cos(h) * std::cos(p)});
    const Vec3 r = levelToBody(pose, Vec3{std::cos(h), 0, -std::sin(h)});
    const double bodyPitch = std::atan2(f.y, std::hypot(f.x, f.z));
    const double bodyHeading = std::atan2(f.x, f.z);
    // The right and up axes of a camera with that pitch and heading but no bank.
    const double sinH = std::sin(bodyHeading);
    const double cosH = std::cos(bodyHeading);
    const double alongRight = r.x * cosH - r.z * sinH;
    const double alongUp =
        -r.x * sinH * std::sin(bodyPitch) + r.y * std::cos(bodyPitch) - r.z * cosH * std::sin(bodyPitch);
    pitch = bodyPitch / kRad;
    bank = std::atan2(-alongUp, alongRight) / kRad;
    heading = wrap180(bodyHeading / kRad);
}

double distanceBetween(const WorldPoint& a, const WorldPoint& b) {
    Pose from;
    from.latitude = a.latitude;
    from.longitude = a.longitude;
    from.altitude = a.altitude;
    const Vec3 d = toAircraft(from, b);
    return std::hypot(d.x, d.y, d.z);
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

FitTransform fitTo(const Fit& fit, bool hasAircraft, const AircraftSize& aircraft) {
    FitTransform f;
    if (!hasAircraft || fit.scaleBy == ScaleBy::None || !(aircraft.wingspanM > 0)) return f;
    f.x = ratio(aircraft.wingspanM, fit.wingspanM);
    f.z = aircraft.lengthM > 0 ? ratio(aircraft.lengthM, fit.lengthM) : f.x;
    f.shiftZ = aircraft.hasNose ? aircraft.noseM - fit.noseM * f.z : 0;
    f.y = fit.scaleBy == ScaleBy::Length ? f.z : f.x;
    return f;
}

Outline aircraftOutline(const Fit& fit, const FitTransform& f, bool hasAircraft, const AircraftSize& aircraft) {
    const bool known = hasAircraft && aircraft.wingspanM > 0;
    Outline o;
    o.spanM = known ? aircraft.wingspanM : fit.wingspanM * f.x;
    o.lengthM = known && aircraft.lengthM > 0 ? aircraft.lengthM : fit.lengthM * f.z;
    o.noseM = known && aircraft.hasNose ? aircraft.noseM : fit.noseM * f.z + f.shiftZ;
    o.halfHeightM = std::max(kMinOutlineHeightM, o.lengthM * kOutlineHeightOfLength);
    return o;
}

bool insideOutline(const Vec3& p, const Outline& o) {
    const double m = kOutlineMarginM;
    if (std::abs(p.y) >= o.halfHeightM + m) return false;
    const double tail = o.noseM - o.lengthM;
    auto box = [&](double halfWidth, double from, double to) {
        return std::abs(p.x) < halfWidth + m && p.z > from - m && p.z < to + m;
    };
    return box(std::max(kMinFuselageRadiusM, o.spanM * kFuselageRadiusOfSpan), tail, o.noseM) ||
           box(o.spanM / 2, tail + o.lengthM * kWingFromTailOfLength, o.noseM - o.lengthM * kWingFromNoseOfLength) ||
           box(o.spanM * kTailplaneOfSpan, tail, tail + o.lengthM * kTailplaneOfLength);
}

double shotDurationSec(const Take& take, const Shot& shot, bool hasHold, double holdSec) {
    if (!take.holds || !hasHold) return shot.durationSec;
    return clamp(holdSec, kHoldMinSec, kHoldMaxSec);
}

bool Run::hasNear(const Shot& shot) const {
    const int n = shot.near;
    return shot.kind == ShotKind::Path && n >= 0 && n < kPointCount && take_.fit.scaleBy != ScaleBy::None &&
           take_.fit.points.has[n] && options_.hasAircraft && options_.aircraft.points.has[n] &&
           options_.aircraft.wingspanM > 0;
}

Vec3 Run::map(const Shot& shot, const Vec3& p, bool keepY) const {
    const FitTransform& f = fit_;
    if (!hasNear(shot)) return fitted(p, f, keepY);
    const int n = shot.near;
    const Vec3& made = take_.fit.points.at[n];
    const Vec3& flown = options_.aircraft.points.at[n];
    return Vec3{flown.x + (p.x - made.x) * f.x, keepY ? p.y : flown.y + (p.y - made.y) * f.y,
                flown.z + (p.z - made.z) * f.z};
}

Run::Run(const Take& take, const RunOptions& options) : take_(take), options_(options) {
    fit_ = fitTo(take_.fit, options_.hasAircraft, options_.aircraft);
    outline_ = aircraftOutline(take_.fit, fit_, options_.hasAircraft, options_.aircraft);
    for (const Shot& shot : take_.shots) {
        durations_.push_back(shotDurationSec(take_, shot, options_.hasHold, options_.holdSec));
    }
    for (double d : durations_) duration_ += d;
    anchorSet_.assign(take_.shots.size(), 0);
    anchorValid_.assign(take_.shots.size(), 0);
    passed_.assign(take_.shots.size(), 0);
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
    const FitTransform& f = fit_;
    if (!anchorSet_[index]) {
        anchorSet_[index] = 1;
        if (shot.kind == ShotKind::Fixed) {
            const Anchor& a = shot.anchor;
            const double distance = a.hasAhead ? a.ahead * f.z + f.shiftZ : pose.groundSpeedKt * kKt * a.aheadSec;
            const double height = a.aboveGround ? a.up - pose.altitudeAboveGround : a.up * f.y;
            // Within the ring: farther out, it comes closer along the axis (evaluator.ts, fixedAnchor).
            const double x = a.side * f.x;
            const double reach = options_.maxDistanceM * kFixedStartOfRing;
            const double room = reach * reach - x * x - height * height;
            double z = distance;
            if (std::hypot(x, height, distance) > reach && room > 0) {
                const double sign = distance > 0 ? 1.0 : (distance < 0 ? -1.0 : 0.0);
                z = sign * std::min(std::abs(distance), std::sqrt(room));
            }
            anchors_[index] = toWorld(pose, Vec3{x, height, z});
            anchorValid_[index] = 1;
        }
    }
    const double u = ease(shot.ease, std::min(1.0, (elapsedSec - startSec) / shotSec));
    Vec3 raw;
    switch (shot.kind) {
        case ShotKind::Orbit: {
            const double a = lerp(shot.fromDeg, shot.toDeg, u) * kRad;
            const double r = shot.radius;
            raw = fitted(Vec3{r * std::sin(a), shot.height, r * std::cos(a)}, f, false);
            break;
        }
        case ShotKind::Path:
            raw = map(shot, spline(shot.keys, u), shot.fromGround);
            break;
        case ShotKind::Fixed:
            raw = anchorValid_[index] ? toAircraft(pose, anchors_[index]) : Vec3{};
            break;
        case ShotKind::World:
            raw = toAircraft(pose, shot.at);
            break;
        case ShotKind::View:
            break;
    }
    if (shot.kind == ShotKind::Fixed) {
        if (std::hypot(raw.x, raw.y, raw.z) > options_.maxDistanceM) {
            // It rolled or flew past the camera, as the shot meant (evaluator.ts, `passed`).
            if (!passed_[index]) return Frame{};
            out.kind = Frame::Kind::Passed;
            return out;
        }
        if (raw.z < 0) passed_[index] = 1;
    }
    if (shot.kind == ShotKind::World) {
        if (std::hypot(raw.x, raw.y, raw.z) > shot.rangeM) {
            out.kind = passed_[index] ? Frame::Kind::Passed : Frame::Kind::OutOfRange;
            return out;
        }
        passed_[index] = 1;
    }
    if ((shot.kind == ShotKind::Fixed || shot.kind == ShotKind::World) &&
        insideOutline(levelToBody(pose, raw), outline_)) {
        out.kind = Frame::Kind::TooClose;
        return out;
    }
    const bool fromGround = shot.kind == ShotKind::Path && shot.fromGround;
    const double ground = fromGround ? -pose.altitudeAboveGround : 0;
    out.kind = Frame::Kind::Camera;
    const bool level = isLevel(shot);
    if (level && !fromGround && hasNear(shot)) {
        // It keeps its offset from where the bank and pitch put that engine or wheel.
        const Vec3& from = options_.aircraft.points.at[shot.near];
        const Vec3 moved = bodyToLevel(pose, from);
        raw = Vec3{raw.x + moved.x - from.x, raw.y + moved.y - from.y, raw.z + moved.z - from.z};
    }
    out.position = Vec3{raw.x, raw.y + ground, raw.z};
    // The ground is only known under the aircraft: a world camera is where its take says.
    if (shot.kind != ShotKind::World) {
        out.position.y = std::max(out.position.y, -pose.altitudeAboveGround + options_.minAboveGroundM);
    }
    if (shot.look.kind == LookKind::Direction) {
        out.pitch = shot.look.pitch;
        out.heading =
            shot.kind == ShotKind::World ? wrap180(shot.look.heading - pose.heading) : shot.look.heading;
    } else {
        Vec3 t = map(shot, shot.look.point, false);
        // A point of the aircraft pitches and banks with it; a height from the ground does not.
        if (level && !fromGround) t = bodyToLevel(pose, t);
        const double lead = shot.look.leadSec * pose.groundSpeedKt * kKt;
        lookAt(out.position, Vec3{t.x, t.y + ground, t.z + lead}, out.pitch, out.heading);
    }
    if (level) {
        // The simulator reads the camera in the aircraft's own axes.
        out.position = levelToBody(pose, out.position);
        levelAttitude(pose, out.pitch, out.heading, out.pitch, out.bank, out.heading);
    }
    return out;
}

}  // namespace sd
