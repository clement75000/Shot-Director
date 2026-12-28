#include "airport.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <limits>

namespace sd {

namespace {

/** An airport found is good for this long, and while the aircraft stays about there. */
constexpr double kAnswerSec = 20;
constexpr double kAnswerWithinM = 1000;
/** Nothing found is asked again sooner: just after a flight loads, the simulator lists no airports. */
constexpr double kNothingSec = 3;
constexpr double kListTimeoutSec = 5;
constexpr double kDetailsTimeoutSec = 2;
/** How many airports are read: a big one's reference point can be further than a few helipads'. */
constexpr size_t kMaxCandidates = 8;

constexpr double kGroundTimeoutSec = 2;
constexpr double kGroundAnswerSec = 5;

const double kUnknown = std::numeric_limits<double>::quiet_NaN();

/** Two places at the same height: distances along the ground. */
Pose level(double latitude, double longitude, double heading) {
    Pose pose{};
    pose.latitude = latitude;
    pose.longitude = longitude;
    pose.heading = heading;
    return pose;
}

double metresAlongGround(const WorldPoint& a, double latitude, double longitude) {
    return distanceBetween(WorldPoint{a.latitude, a.longitude, 0}, WorldPoint{latitude, longitude, 0});
}

}  // namespace

std::string runwayName(int number, int designator) {
    static const char* kCompass[] = {"N", "NE", "E", "SE", "S", "SW", "W", "NW"};
    std::string name;
    if (number >= 1 && number <= 36) {
        char buf[8];
        std::snprintf(buf, sizeof buf, "%02d", number);
        name = buf;
    } else if (number >= 37 && number <= 44) {
        name = kCompass[number - 37];
    } else {
        return "";
    }
    switch (designator) {
        case 1: return name + "L";
        case 2: return name + "R";
        case 3: return name + "C";
        case 4: return name + "W";  // on water
        case 5: return name + "A";
        case 6: return name + "B";
        default: return name;
    }
}

namespace {

/** A place seen from a runway's centre: `x` across it, `z` along it, in metres. */
Vec3 alongRunway(const WorldPoint& at, const Runway& r) {
    return toAircraft(level(r.latitude, r.longitude, r.heading), WorldPoint{at.latitude, at.longitude, 0});
}

}  // namespace

bool isOnRunway(const WorldPoint& at, const Airport& airport) {
    return std::any_of(airport.runways.begin(), airport.runways.end(), [&at](const Runway& r) {
        const Vec3 p = alongRunway(at, r);
        return std::fabs(p.x) <= r.widthM / 2 && std::fabs(p.z) <= r.lengthM / 2;
    });
}

double distanceToRunways(const WorldPoint& from, const Airport& airport) {
    double nearest = std::numeric_limits<double>::infinity();
    for (const Runway& r : airport.runways) {
        const Vec3 p = alongRunway(from, r);
        const double beyond = std::max(0.0, std::fabs(p.z) - r.lengthM / 2);
        nearest = std::min(nearest, std::hypot(p.x, beyond));
    }
    return nearest;
}

AirportFinder::State AirportFinder::look(const WorldPoint& at, double wallSec) {
    if (step_ != Step::Idle) return State::Pending;
    const double goodFor = answer_ == State::Found ? kAnswerSec : kNothingSec;
    if (answered_ && wallSec - answeredWall_ < goodFor &&
        metresAlongGround(at, answeredAt_.latitude, answeredAt_.longitude) < kAnswerWithinM) {
        return answer_;
    }
    at_ = at;
    near_.clear();
    best_ = Airport{};
    step_ = Step::AskList;
    return State::Pending;
}

AirportFinder::Ask AirportFinder::next(double wallSec) {
    const auto answer = [&](State state) {
        step_ = Step::Idle;
        answered_ = true;
        answer_ = state;
        answeredAt_ = at_;
        answeredWall_ = wallSec;
        return Ask::Nothing;
    };
    if (step_ == Step::AwaitList && wallSec - askedWall_ > kListTimeoutSec) return answer(State::Failed);
    // The simulator doesn't know this one after all: on to the next.
    if (step_ == Step::AwaitDetails && wallSec - askedWall_ > kDetailsTimeoutSec) nextCandidate();
    if (step_ == Step::AskList) {
        step_ = Step::AwaitList;
        askedWall_ = wallSec;
        return Ask::List;
    }
    if (step_ == Step::AskDetails) {
        if (candidate_.icao.empty()) {
            if (best_.runways.empty()) return answer(State::None);
            found_ = best_;
            return answer(State::Found);
        }
        step_ = Step::AwaitDetails;
        askedWall_ = wallSec;
        return Ask::Details;
    }
    return Ask::Nothing;
}

void AirportFinder::listed(const std::string& icao, double latitude, double longitude) {
    if (step_ != Step::AwaitList || icao.empty()) return;
    const double metres = metresAlongGround(at_, latitude, longitude);
    if (metres <= kAirportWithinM) near_.push_back(Listed{icao, metres});
}

void AirportFinder::listEnd() {
    if (step_ != Step::AwaitList) return;
    std::sort(near_.begin(), near_.end(), [](const Listed& a, const Listed& b) { return a.metres < b.metres; });
    if (near_.size() > kMaxCandidates) near_.resize(kMaxCandidates);
    nextCandidate();
}

void AirportFinder::nextCandidate() {
    candidate_ = Airport{};
    runwayIds_.clear();
    thresholds_.clear();
    if (!near_.empty()) {
        candidate_.icao = near_.front().icao;
        near_.erase(near_.begin());
    }
    step_ = Step::AskDetails;  // with no candidate left, the search is over
}

void AirportFinder::details(const std::string& name, double altitude) {
    if (step_ != Step::AwaitDetails) return;
    candidate_.name = name;
    candidate_.altitude = altitude;
}

void AirportFinder::runway(unsigned long id, const Runway& runway) {
    if (step_ != Step::AwaitDetails || !(runway.lengthM > 0)) return;
    candidate_.runways.push_back(runway);
    runwayIds_.push_back(id);
    thresholds_.push_back(0);
}

void AirportFinder::threshold(unsigned long runwayId, double lengthM) {
    if (step_ != Step::AwaitDetails) return;
    for (size_t i = 0; i < runwayIds_.size(); ++i) {
        if (runwayIds_[i] != runwayId) continue;
        Runway& r = candidate_.runways[i];
        // Never past the middle, whatever the scenery says.
        const double m = lengthM > 0 ? std::min(lengthM, r.lengthM / 2) : 0;
        if (thresholds_[i] == 0) r.primary.thresholdM = m;
        if (thresholds_[i] == 1) r.secondary.thresholdM = m;
        ++thresholds_[i];
        return;
    }
}

void AirportFinder::detailsEnd() {
    if (step_ != Step::AwaitDetails) return;
    if (!candidate_.runways.empty()) {
        const double metres = distanceToRunways(at_, candidate_);
        if (best_.runways.empty() || metres < bestM_) {
            best_ = candidate_;
            bestM_ = metres;
        }
    }
    nextCandidate();
}

void AirportFinder::clear() { *this = AirportFinder(); }

bool GroundProbe::same(const std::vector<GroundPoint>& points) const {
    if (points.size() != points_.size()) return false;
    for (size_t i = 0; i < points.size(); ++i) {
        if (std::fabs(points[i].latitude - points_[i].latitude) > 1e-9 ||
            std::fabs(points[i].longitude - points_[i].longitude) > 1e-9) {
            return false;
        }
    }
    return true;
}

bool GroundProbe::measure(const std::vector<GroundPoint>& points, double wallSec) {
    if (started_ && same(points)) {
        if (!ready_) return false;
        if (wallSec - sinceWall_ < kGroundAnswerSec) return true;
    }
    started_ = true;
    points_ = points;
    heights_.assign(points.size(), kUnknown);
    missing_ = points.size();
    ready_ = points.empty();
    asked_ = false;
    sinceWall_ = wallSec;
    ++round_;
    return ready_;
}

bool GroundProbe::next(double wallSec, std::vector<GroundPoint>& points) {
    if (!started_ || ready_) return false;
    if (!asked_) {
        asked_ = true;
        sinceWall_ = wallSec;
        points = points_;
        return true;
    }
    if (missing_ == 0 || wallSec - sinceWall_ > kGroundTimeoutSec) {
        ready_ = true;
        sinceWall_ = wallSec;
    }
    return false;
}

void GroundProbe::height(int round, size_t index, double metres) {
    if (round != round_ || ready_ || index >= heights_.size() || !std::isnan(heights_[index])) return;
    if (!std::isfinite(metres)) return;
    heights_[index] = metres;
    --missing_;
}

void GroundProbe::clear() {
    const int round = round_;  // answers still on their way belong to a past round
    *this = GroundProbe();
    round_ = round + 1;
}

}  // namespace sd
