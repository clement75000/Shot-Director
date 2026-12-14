#include "fit_profiles.h"

#include <cmath>

#include "json.h"
#include "take.h"

namespace sd {

namespace {

/** Largest profiles file read, in bytes (200 profiles take about 40 kB). */
constexpr size_t kMaxProfilesBytes = 256 * 1024;

bool sameEyepoint(const Vec3& a, const Vec3& b) {
    return std::fabs(a.x - b.x) <= kEyepointMatchM && std::fabs(a.y - b.y) <= kEyepointMatchM &&
           std::fabs(a.z - b.z) <= kEyepointMatchM;
}

bool readVec3(const JsonValue* v, Vec3& out) {
    if (!v || !v->isArray() || v->items().size() != 3) return false;
    for (const JsonValue& c : v->items()) {
        if (!c.isNumber() || !std::isfinite(c.asNumber())) return false;
    }
    out = Vec3{v->items()[0].asNumber(), v->items()[1].asNumber(), v->items()[2].asNumber()};
    return true;
}

}  // namespace

std::string aircraftKey(const std::string& model, const std::string& title) {
    const std::string code = aircraftModel(model);
    if (!code.empty()) return "model:" + code;
    size_t from = 0;
    size_t to = title.size();
    while (from < to && (title[from] == ' ' || title[from] == '\t')) ++from;
    while (to > from && (title[to - 1] == ' ' || title[to - 1] == '\t')) --to;
    if (from == to) return "";
    return "title:" + title.substr(from, to - from);
}

bool validMeasurement(double lengthM, double noseM) {
    return std::isfinite(lengthM) && std::isfinite(noseM) && lengthM >= kMinLengthM && lengthM <= kMaxLengthM &&
           std::fabs(noseM) <= kMaxNoseM;
}

const FitProfile* FitProfiles::find(const std::string& key, const Vec3& eyepoint) const {
    if (key.empty()) return nullptr;
    for (const FitProfile& p : profiles_) {
        if (p.key == key && sameEyepoint(p.eyepoint, eyepoint)) return &p;
    }
    return nullptr;
}

void FitProfiles::set(const FitProfile& profile) {
    forget(profile.key, profile.eyepoint);
    profiles_.push_back(profile);
    if (profiles_.size() > kMaxFitProfiles) profiles_.erase(profiles_.begin());
}

bool FitProfiles::forget(const std::string& key, const Vec3& eyepoint) {
    for (size_t i = 0; i < profiles_.size(); ++i) {
        if (profiles_[i].key == key && sameEyepoint(profiles_[i].eyepoint, eyepoint)) {
            profiles_.erase(profiles_.begin() + static_cast<std::ptrdiff_t>(i));
            return true;
        }
    }
    return false;
}

std::string FitProfiles::toJson() const {
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("v", kFitProfilesVersion).key("profiles").beginArray();
    for (const FitProfile& p : profiles_) {
        w.beginObject().kv("key", p.key).key("eyepoint").beginArray();
        w.value(p.eyepoint.x).value(p.eyepoint.y).value(p.eyepoint.z);
        w.endArray().kv("lengthM", p.lengthM).kv("noseM", p.noseM).endObject();
    }
    w.endArray().endObject();
    return out;
}

bool FitProfiles::fromJson(const std::string& text) {
    profiles_.clear();
    JsonValue doc;
    std::string error;
    if (!parseJson(text.c_str(), text.size(), doc, &error) || !doc.isObject()) return false;
    const JsonValue* v = doc.get("v");
    const JsonValue* list = doc.get("profiles");
    if (!v || v->asNumber() != kFitProfilesVersion || !list || !list->isArray()) return false;
    for (const JsonValue& item : list->items()) {
        FitProfile p;
        const JsonValue* key = item.get("key");
        const JsonValue* length = item.get("lengthM");
        const JsonValue* nose = item.get("noseM");
        if (!key || !key->isString() || key->asString().empty() || !readVec3(item.get("eyepoint"), p.eyepoint) ||
            !length || !nose) {
            continue;
        }
        p.key = key->asString();
        p.lengthM = length->asNumber(-1);
        p.noseM = nose->asNumber(1e9);
        if (validMeasurement(p.lengthM, p.noseM)) set(p);
    }
    return true;
}

bool FitProfiles::load(Folder& folder) {
    std::string text;
    if (!folder.readFile(kFitProfilesFile, kMaxProfilesBytes, text)) {
        profiles_.clear();
        return false;
    }
    return fromJson(text);
}

bool FitProfiles::save(Folder& folder) const { return folder.writeFile(kFitProfilesFile, toJson()); }

}  // namespace sd
