// Fit profiles: the nose and length of an aircraft as the player measured them with Shot Director's
// own camera (the panel's Measure screen). They replace the estimate of core/aircraft for that
// aircraft, and are kept in the work folder (docs/architecture.md, "Fitting any aircraft").
#pragma once

#include <string>
#include <vector>

#include "aircraft.h"
#include "files.h"

namespace sd {

constexpr const char* kFitProfilesFile = "fit-profiles.json";
constexpr int kFitProfilesVersion = 1;
/** Most profiles kept; past it, the oldest go. */
constexpr size_t kMaxFitProfiles = 200;
/**
 * A profile applies only to an aircraft with the same eyepoint (to this distance), because camera
 * positions are relative to it: two aircraft of one type (FlyByWire's and Asobo's A320neo) can
 * put it in different places.
 */
constexpr double kEyepointMatchM = 0.1;
/** The format's bounds for `fit.lengthM` and `fit.noseM` (docs/take-format.md). */
constexpr double kMinLengthM = 1;
constexpr double kMaxLengthM = 120;
constexpr double kMaxNoseM = 120;

struct FitProfile {
    std::string key;  // aircraftKey()
    Vec3 eyepoint;    // EYEPOINT POSITION when it was measured, metres
    double lengthM = 0;
    double noseM = 0;  // ahead of the reference point
};

/**
 * The key an aircraft's profile is kept under: `model:` and its type (`ATC MODEL`, the same for
 * every livery), or `title:` and its title when the simulator gives no type. Empty while neither
 * is known. The panel keys its LOD rings the same way.
 */
std::string aircraftKey(const std::string& model, const std::string& title);

/** A measurement the format can hold: length 1–120 m, nose −120…120 m. */
bool validMeasurement(double lengthM, double noseM);

class FitProfiles {
public:
    /** Reads the work folder's profiles. A missing or unreadable file leaves none (false). */
    bool load(Folder& folder);
    bool save(Folder& folder) const;

    /** The profile of this aircraft, or nullptr. */
    const FitProfile* find(const std::string& key, const Vec3& eyepoint) const;
    /** Adds the profile, replacing this aircraft's. */
    void set(const FitProfile& profile);
    /** Forgets this aircraft's profile; false if it had none. */
    bool forget(const std::string& key, const Vec3& eyepoint);

    const std::vector<FitProfile>& all() const { return profiles_; }
    std::string toJson() const;
    /** Reads profiles from JSON text; entries that don't parse are left out. False if not JSON. */
    bool fromJson(const std::string& text);

private:
    std::vector<FitProfile> profiles_;
};

}  // namespace sd
