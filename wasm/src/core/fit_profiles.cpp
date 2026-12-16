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

/** A string field, trimmed; empty when absent. False when present but not a string. */
bool readText(const JsonValue& item, const char* name, std::string& out) {
    out.clear();
    const JsonValue* v = item.get(name);
    if (!v) return true;
    if (!v->isString()) return false;
    const std::string& s = v->asString();
    size_t from = 0;
    size_t to = s.size();
    while (from < to && (s[from] == ' ' || s[from] == '\t')) ++from;
    while (to > from && (s[to - 1] == ' ' || s[to - 1] == '\t')) --to;
    out = s.substr(from, to - from);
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

bool validEyepoint(const Vec3& e) {
    for (double c : {e.x, e.y, e.z}) {
        if (!std::isfinite(c) || std::fabs(c) > kMaxEyepointM) return false;
    }
    return true;
}

bool readProfile(const JsonValue& value, FitProfile& out) {
    if (!value.isObject()) return false;
    FitProfile p;
    std::string model;
    if (!readText(value, "model", model) || !readText(value, "title", p.title)) return false;
    if (model.size() > kMaxAircraftModel || p.title.size() > kMaxAircraftTitle) return false;
    p.key = aircraftKey(model, p.title);
    const JsonValue* length = value.get("lengthM");
    const JsonValue* nose = value.get("noseM");
    if (p.key.empty() || !readVec3(value.get("eyepoint"), p.eyepoint) || !validEyepoint(p.eyepoint) || !length ||
        !nose || !length->isNumber() || !nose->isNumber()) {
        return false;
    }
    p.lengthM = length->asNumber();
    p.noseM = nose->asNumber();
    if (!validMeasurement(p.lengthM, p.noseM)) return false;
    out = p;
    return true;
}

void writeProfile(JsonWriter& w, const FitProfile& p) {
    w.beginObject();
    const size_t colon = p.key.find(':');
    const std::string kind = p.key.substr(0, colon);
    const std::string name = colon == std::string::npos ? "" : p.key.substr(colon + 1);
    if (kind == "model") {
        w.kv("model", name);
        if (!p.title.empty()) w.kv("title", p.title);
    } else {
        w.kv("title", name);
    }
    w.key("eyepoint").beginArray().value(p.eyepoint.x).value(p.eyepoint.y).value(p.eyepoint.z).endArray();
    w.kv("lengthM", p.lengthM).kv("noseM", p.noseM).endObject();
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
        w.endArray().kv("lengthM", p.lengthM).kv("noseM", p.noseM);
        if (!p.title.empty()) w.kv("title", p.title);
        w.endObject();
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
        const JsonValue* title = item.get("title");
        if (title && title->isString() && title->asString().size() <= kMaxAircraftTitle) p.title = title->asString();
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
