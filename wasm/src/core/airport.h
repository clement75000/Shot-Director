// The airport around the aircraft, for the panel's airport spots: which one, its runways, and how high
// the ground is at the places a camera goes. The simulator answers these questions later, over
// several messages: the two classes here keep track of that, and module.cpp does the asking.
#pragma once

#include <string>
#include <vector>

#include "evaluator.h"

namespace sd {

/** Airports further than this are not offered. */
constexpr double kAirportWithinM = 10000;
/** Places measured at once (ground heights). */
constexpr size_t kMaxGroundPoints = 128;

/** One end of a runway: the name painted there, and how far in its landing threshold is. */
struct RunwayEnd {
    std::string name;
    double thresholdM = 0;
};

/**
 * A runway, by its centre. The simulator gives an altitude and a slope too, but they are tens of
 * metres off at many airports (spike S16), so they are left out: ask for the ground instead.
 */
struct Runway {
    double latitude = 0;
    double longitude = 0;
    double heading = 0;  // degrees true, from the primary end to the secondary one
    double lengthM = 0;
    double widthM = 0;
    RunwayEnd primary;
    RunwayEnd secondary;
};

struct Airport {
    std::string icao;
    std::string name;
    double altitude = 0;  // of the airport, metres: only to tell a ground height that can't be right
    std::vector<Runway> runways;
};

/** `09`, `18R`: a runway end's name, from the simulator's number and designator. */
std::string runwayName(int number, int designator);

/** Metres from a place to the nearest point of an airport's runways, along the ground. */
double distanceToRunways(const WorldPoint& from, const Airport& airport);

/** Whether a place is on one of an airport's runways. */
bool isOnRunway(const WorldPoint& at, const Airport& airport);

/**
 * Finds the airport whose runways are the nearest. The simulator lists the airports around by their
 * reference points, helipads included: the nearest few are read one by one, and the nearest runway wins.
 */
class AirportFinder {
public:
    enum class State { Pending, Found, None, Failed };
    /** What to ask the simulator now. */
    enum class Ask { Nothing, List, Details };

    /** The answer for an aircraft at `at`, or Pending while a search runs (started here if needed). */
    State look(const WorldPoint& at, double wallSec);
    /** The last one found: it stays while another search runs, or finds nothing. */
    const Airport& airport() const { return found_; }

    /** Call every tick: each question is handed out once. Also gives up on answers that never came. */
    Ask next(double wallSec);
    /** The airport to ask the details of. */
    const std::string& asked() const { return candidate_.icao; }

    void listed(const std::string& icao, double latitude, double longitude);
    void listEnd();
    void details(const std::string& name, double altitude);
    /** `id` is the simulator's number for this record, which its thresholds name as their parent. */
    void runway(unsigned long id, const Runway& runway);
    /** The two ends come in order: the primary one, then the secondary one. */
    void threshold(unsigned long runwayId, double lengthM);
    void detailsEnd();

    void clear();

private:
    enum class Step { Idle, AskList, AwaitList, AskDetails, AwaitDetails };
    struct Listed {
        std::string icao;
        double metres;
    };
    void nextCandidate();

    Step step_ = Step::Idle;
    double askedWall_ = 0;
    WorldPoint at_;
    std::vector<Listed> near_;
    Airport candidate_;
    std::vector<unsigned long> runwayIds_;
    std::vector<int> thresholds_;  // how many each runway has had
    Airport best_;
    double bestM_ = 0;

    bool answered_ = false;
    State answer_ = State::None;
    WorldPoint answeredAt_;
    double answeredWall_ = 0;
    Airport found_;
};

struct GroundPoint {
    double latitude = 0;
    double longitude = 0;
};

/** The ground's height at a list of places, measured by the module with an invisible object at each. */
class GroundProbe {
public:
    /** The answer for these places is ready; otherwise it is being measured (started here if needed). */
    bool measure(const std::vector<GroundPoint>& points, double wallSec);
    /** Metres above mean sea level, in the order asked; NaN where the simulator gave none. */
    const std::vector<double>& heights() const { return heights_; }

    /** The places to measure now: handed out once per measurement. Also gives up on late ones. */
    bool next(double wallSec, std::vector<GroundPoint>& points);
    /** Tells one measurement from the next, for answers that come late. */
    int round() const { return round_; }
    void height(int round, size_t index, double metres);

    void clear();

private:
    bool same(const std::vector<GroundPoint>& points) const;

    std::vector<GroundPoint> points_;
    std::vector<double> heights_;
    size_t missing_ = 0;
    bool started_ = false;
    bool asked_ = false;
    bool ready_ = false;
    int round_ = 0;
    double sinceWall_ = 0;
};

}  // namespace sd
