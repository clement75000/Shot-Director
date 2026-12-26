#include "take.h"

#include <cctype>
#include <cmath>
#include <cstdio>

#include "evaluator.h"

namespace sd {

namespace {

// Limits of format version 6 (packages/take-format/src/schema.ts, LIMITS).
constexpr double kMaxCoordinateM = 2000;
constexpr double kWorldRangeMinM = 20;
constexpr double kWorldRangeMaxM = 1000;
constexpr double kWorldAltitudeMinM = -500;
constexpr double kWorldAltitudeMaxM = 30000;
constexpr double kShotMinSec = 0.5;
constexpr size_t kMaxAircraft = 16;
constexpr size_t kMaxAircraftLength = 32;
constexpr double kShotMaxSec = 600;
constexpr size_t kMaxShots = 64;
constexpr size_t kMaxKeys = 64;
constexpr size_t kMaxIdLength = 64;

struct Reader {
    std::string& error;

    bool fail(const std::string& where, const char* what) {
        if (error.empty()) error = where + ": " + what;
        return false;
    }

    bool number(const JsonValue& obj, const char* key, double lo, double hi, double& out, const std::string& where,
                bool required = true) {
        const JsonValue* v = obj.get(key);
        if (!v) return required ? fail(where + "." + key, "missing") : true;
        if (!v->isNumber()) return fail(where + "." + key, "not a number");
        const double d = v->asNumber();
        if (!(d >= lo && d <= hi)) return fail(where + "." + key, "out of range");
        out = d;
        return true;
    }

    bool boolean(const JsonValue& obj, const char* key, bool& out, const std::string& where) {
        const JsonValue* v = obj.get(key);
        if (!v) return true;
        if (!v->isBool()) return fail(where + "." + key, "not a boolean");
        out = v->asBool();
        return true;
    }

    /** `level`: absent, or true (schema.ts, levelSchema). */
    bool level(const JsonValue& obj, bool& out, const std::string& where) {
        if (!boolean(obj, "level", out, where)) return false;
        return !obj.get("level") || out ? true : fail(where + ".level", "true, or absent");
    }

    bool vec3(const JsonValue* v, Vec3& out, const std::string& where) {
        if (!v || !v->isArray() || v->items().size() != 3) return fail(where, "not a point [x, y, z]");
        double c[3];
        for (int i = 0; i < 3; ++i) {
            const JsonValue& item = v->items()[static_cast<size_t>(i)];
            if (!item.isNumber() || !(std::fabs(item.asNumber()) <= kMaxCoordinateM)) {
                return fail(where, "coordinate out of range");
            }
            c[i] = item.asNumber();
        }
        out = Vec3{c[0], c[1], c[2]};
        return true;
    }

    bool ease(const JsonValue& obj, Ease& out, const std::string& where) {
        const JsonValue* v = obj.get("ease");
        if (!v) return true;
        const std::string& s = v->asString();
        if (s == "linear") out = Ease::Linear;
        else if (s == "inOut") out = Ease::InOut;
        else if (s == "in") out = Ease::In;
        else if (s == "out") out = Ease::Out;
        else return fail(where + ".ease", "unknown");
        return true;
    }

    bool look(const JsonValue& obj, Look& out, const std::string& where) {
        const JsonValue* v = obj.get("look");
        if (!v) return true;
        if (!v->isObject()) return fail(where + ".look", "not an object");
        const JsonValue* kind = v->get("kind");
        const std::string w = where + ".look";
        if (kind && kind->asString() == "target") {
            out.kind = LookKind::Target;
            return vec3(v->get("point"), out.point, w + ".point") && number(*v, "leadSec", 0, 30, out.leadSec, w, false);
        }
        if (kind && kind->asString() == "direction") {
            out.kind = LookKind::Direction;
            return number(*v, "pitch", -89, 89, out.pitch, w) && number(*v, "heading", -180, 180, out.heading, w);
        }
        return fail(w + ".kind", "unknown");
    }

    static bool viewRole(const std::string& s) {
        static const char* const kRoles[] = {"captain",    "first-officer", "window-left", "window-right",
                                             "wing-left",  "wing-right",    "engine-left", "engine-right",
                                             "tail",       "belly"};
        for (const char* r : kRoles)
            if (s == r) return true;
        return false;
    }

    bool viewType(const std::string& s, ViewType& out) {
        if (s == "pilot") out = ViewType::Pilot;
        else if (s == "instrument") out = ViewType::Instrument;
        else if (s == "quickview") out = ViewType::Quickview;
        else if (s == "externalQuickview") out = ViewType::ExternalQuickview;
        else if (s == "fixed") out = ViewType::Fixed;
        else return false;
        return true;
    }

    bool shot(const JsonValue& v, Shot& out, const std::string& where) {
        if (!v.isObject()) return fail(where, "not an object");
        const JsonValue* kind = v.get("kind");
        if (!kind || !kind->isString()) return fail(where + ".kind", "missing");
        if (!number(v, "durationSec", kShotMinSec, kShotMaxSec, out.durationSec, where)) return false;
        const std::string& k = kind->asString();
        if (k == "view") {
            out.kind = ShotKind::View;
            const JsonValue* view = v.get("view");
            if (!view || !view->isObject()) return fail(where + ".view", "missing");
            const JsonValue* type = view->get("type");
            if (!type || !viewType(type->asString(), out.viewType)) return fail(where + ".view.type", "unknown");
            double index = 0;
            if (!number(*view, "index", 0, 99, index, where + ".view")) return false;
            if (index != std::floor(index)) return fail(where + ".view.index", "not a whole number");
            out.viewIndex = static_cast<int>(index);
            // Version 4: what the view shows. The panel plays the flown aircraft's view of the
            // role, so the module plays the type and index it is given; it only checks the name.
            if (const JsonValue* role = view->get("role")) {
                if (!viewRole(role->asString())) return fail(where + ".view.role", "unknown");
            }
            return true;
        }
        if (!ease(v, out.ease, where) || !look(v, out.look, where)) return false;
        if (k == "orbit") {
            out.kind = ShotKind::Orbit;
            return number(v, "radius", 0, kMaxCoordinateM, out.radius, where) &&
                   number(v, "height", -kMaxCoordinateM, kMaxCoordinateM, out.height, where) &&
                   number(v, "fromDeg", -1080, 1080, out.fromDeg, where) &&
                   number(v, "toDeg", -1080, 1080, out.toDeg, where) && level(v, out.level, where);
        }
        if (k == "path") {
            out.kind = ShotKind::Path;
            const JsonValue* keys = v.get("keys");
            if (!keys || !keys->isArray() || keys->items().size() < 2 || keys->items().size() > kMaxKeys) {
                return fail(where + ".keys", "needs 2 to 64 points");
            }
            for (size_t i = 0; i < keys->items().size(); ++i) {
                Vec3 p;
                if (!vec3(&keys->items()[i], p, where + ".keys")) return false;
                out.keys.push_back(p);
            }
            if (const JsonValue* near = v.get("near")) {
                out.near = near->isString() ? pointIndex(near->asString()) : -1;
                if (out.near < 0) return fail(where + ".near", "unknown point");
            }
            return boolean(v, "fromGround", out.fromGround, where) && level(v, out.level, where);
        }
        if (k == "fixed") {
            out.kind = ShotKind::Fixed;
            const JsonValue* a = v.get("anchor");
            if (!a || !a->isObject()) return fail(where + ".anchor", "missing");
            const std::string w = where + ".anchor";
            out.anchor.hasAhead = a->get("ahead") != nullptr;
            const JsonValue* above = a->get("aboveGround");
            if (!above || !above->isBool()) return fail(w + ".aboveGround", "missing");
            out.anchor.aboveGround = above->asBool();
            return number(*a, "ahead", -kMaxCoordinateM, kMaxCoordinateM, out.anchor.ahead, w, false) &&
                   number(*a, "aheadSec", 0, 120, out.anchor.aheadSec, w, false) &&
                   number(*a, "side", -kMaxCoordinateM, kMaxCoordinateM, out.anchor.side, w) &&
                   number(*a, "up", -kMaxCoordinateM, kMaxCoordinateM, out.anchor.up, w);
        }
        if (k == "world") {
            out.kind = ShotKind::World;
            const JsonValue* at = v.get("at");
            if (!at || !at->isObject()) return fail(where + ".at", "missing");
            const std::string w = where + ".at";
            return number(*at, "latitude", -90, 90, out.at.latitude, w) &&
                   number(*at, "longitude", -180, 180, out.at.longitude, w) &&
                   number(*at, "altitude", kWorldAltitudeMinM, kWorldAltitudeMaxM, out.at.altitude, w) &&
                   number(v, "rangeM", kWorldRangeMinM, kWorldRangeMaxM, out.rangeM, where);
        }
        return fail(where + ".kind", "unknown");
    }
};

}  // namespace

const char* const kPointNames[kPointCount] = {"engine1",  "engine2",  "engine3",  "engine4",
                                                "gearNose", "gearLeft", "gearRight"};

int pointIndex(const std::string& name) {
    for (int i = 0; i < kPointCount; ++i) {
        if (name == kPointNames[i]) return i;
    }
    return -1;
}

namespace {

bool validId(const std::string& id) {
    if (id.empty() || id.size() > kMaxIdLength) return false;
    for (size_t i = 0; i < id.size(); ++i) {
        const char c = id[i];
        const bool alnum = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9');
        if (!alnum && !(i > 0 && c == '-')) return false;
    }
    return true;
}

}  // namespace

bool parseTake(const JsonValue& value, Take& out, std::string& error) {
    error.clear();
    Reader r{error};
    if (!value.isObject()) return r.fail("take", "not an object");
    const JsonValue* format = value.get("format");
    if (!format || format->asString() != "shot-director/take") return r.fail("take.format", "not a take");
    // Version 1 is read as the panel migrates it (document.ts): external apps may still send it.
    const JsonValue* version = value.get("version");
    const double v = version ? version->asNumber() : 0;
    if (v != 1.0 && v != 2.0 && v != 3.0 && v != 4.0 && v != 5.0 && v != 6.0) {
        return r.fail("take.version", "unsupported version");
    }
    const JsonValue* id = value.get("id");
    if (!id || !validId(id->asString())) return r.fail("take.id", "invalid");
    const JsonValue* title = value.get("title");
    if (!title || title->asString().empty()) return r.fail("take.title", "missing");

    Take take;
    take.id = id->asString();
    take.title = title->asString().substr(0, 120);

    const JsonValue* when = value.get("when");
    if (!when || !when->isObject()) return r.fail("take.when", "missing");
    if (const JsonValue* g = when->get("onGround")) take.when.onGround = g->asBool() ? 1 : 0;
    take.when.hasMinGroundSpeed = when->get("minGroundSpeedKt") != nullptr;
    take.when.hasMaxGroundSpeed = when->get("maxGroundSpeedKt") != nullptr;
    if (!r.number(*when, "minGroundSpeedKt", 0, 1000, take.when.minGroundSpeedKt, "take.when", false) ||
        !r.number(*when, "maxGroundSpeedKt", 0, 1000, take.when.maxGroundSpeedKt, "take.when", false)) {
        return false;
    }
    if (const JsonValue* aircraft = when->get("aircraft")) {
        if (!aircraft->isArray() || aircraft->items().empty() || aircraft->items().size() > kMaxAircraft) {
            return r.fail("take.when.aircraft", "needs 1 to 16 aircraft");
        }
        for (const JsonValue& a : aircraft->items()) {
            const std::string model = aircraftModel(a.asString());
            if (model.empty() || model.size() > kMaxAircraftLength) return r.fail("take.when.aircraft", "invalid");
            take.when.aircraft.push_back(model);
        }
    }

    const JsonValue* fit = value.get("fit");
    if (!fit || !fit->isObject()) return r.fail("take.fit", "missing");
    if (!r.number(*fit, "wingspanM", 1, 120, take.fit.wingspanM, "take.fit") ||
        !r.number(*fit, "lengthM", 1, 120, take.fit.lengthM, "take.fit")) {
        return false;
    }
    if (v == 1.0) {
        take.fit.noseM = std::round(take.fit.lengthM * kV1NoseFraction * 100) / 100;
    } else if (!r.number(*fit, "noseM", -120, 120, take.fit.noseM, "take.fit")) {
        return false;
    }
    const JsonValue* scaleBy = fit->get("scaleBy");
    const std::string sb = scaleBy ? scaleBy->asString() : "";
    if (const JsonValue* points = fit->get("points")) {
        if (!points->isObject()) return r.fail("take.fit.points", "not an object");
        for (int i = 0; i < kPointCount; ++i) {
            const JsonValue* p = points->get(kPointNames[i]);
            if (!p) continue;
            if (!r.vec3(p, take.fit.points.at[i], std::string("take.fit.points.") + kPointNames[i])) return false;
            take.fit.points.has[i] = true;
        }
    }
    if (sb == "none") take.fit.scaleBy = ScaleBy::None;
    else if (sb == "wingspan") take.fit.scaleBy = ScaleBy::Wingspan;
    else if (sb == "length") take.fit.scaleBy = ScaleBy::Length;
    else return r.fail("take.fit.scaleBy", "unknown");

    if (!r.boolean(value, "holds", take.holds, "take")) return false;

    const JsonValue* shots = value.get("shots");
    if (!shots || !shots->isArray() || shots->items().empty() || shots->items().size() > kMaxShots) {
        return r.fail("take.shots", "needs 1 to 64 shots");
    }
    for (size_t i = 0; i < shots->items().size(); ++i) {
        Shot s;
        char where[32];
        std::snprintf(where, sizeof where, "take.shots[%u]", static_cast<unsigned>(i));
        if (!r.shot(shots->items()[i], s, where)) return false;
        take.shots.push_back(static_cast<Shot&&>(s));
    }
    out = static_cast<Take&&>(take);
    return true;
}

const char* viewTypeName(ViewType type) {
    switch (type) {
        case ViewType::Pilot: return "pilot";
        case ViewType::Instrument: return "instrument";
        case ViewType::Quickview: return "quickview";
        case ViewType::ExternalQuickview: return "externalQuickview";
        case ViewType::Fixed: return "fixed";
    }
    return "pilot";
}

std::string aircraftModel(const std::string& raw) {
    size_t begin = 0;
    size_t end = raw.size();
    while (begin < end && std::isspace(static_cast<unsigned char>(raw[begin]))) ++begin;
    while (end > begin && std::isspace(static_cast<unsigned char>(raw[end - 1]))) --end;
    std::string s = raw.substr(begin, end - begin);
    std::string upper;
    for (char c : s) upper += static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
    // `TT:ATCCOM.AC_MODEL_A20N.0.text`, or `ATCCOM.AC_MODEL A310` as some aircraft give it.
    const std::string tt = "TT:";
    const std::string prefix = "ATCCOM.AC_MODEL";
    const std::string suffix = ".0.TEXT";
    size_t from = upper.compare(0, tt.size(), tt) == 0 ? tt.size() : 0;
    if (upper.compare(from, prefix.size(), prefix) != 0) return upper;
    std::string code = upper.substr(from + prefix.size());
    if (code.size() >= suffix.size() && code.compare(code.size() - suffix.size(), suffix.size(), suffix) == 0)
        code.erase(code.size() - suffix.size());
    if (!code.empty() && (code[0] == '_' || code[0] == ' ')) code.erase(0, 1);
    return aircraftModel(code);
}

std::string takeMismatch(const Take& take, bool onGround, double groundSpeedKt, const std::string& model,
                         const WorldPoint* position) {
    const When& w = take.when;
    if (!w.aircraft.empty()) {
        const std::string flown = aircraftModel(model);
        bool bound = false;
        std::string list;
        for (const std::string& m : w.aircraft) {
            bound = bound || m == flown;
            list += (list.empty() ? "" : ", ") + m;
        }
        if (!bound) return "Only for the " + list + ".";
    }
    if (w.onGround == 1 && !onGround) return "Only on the ground.";
    if (w.onGround == 0 && onGround) return "Only in flight.";
    char buf[48];
    if (w.hasMinGroundSpeed && groundSpeedKt < w.minGroundSpeedKt) {
        std::snprintf(buf, sizeof buf, "Above %g kt only.", w.minGroundSpeedKt);
        return buf;
    }
    if (w.hasMaxGroundSpeed && groundSpeedKt > w.maxGroundSpeedKt) {
        return (w.onGround == 1 && w.maxGroundSpeedKt <= 2) ? "Stopped only." : "Taxi speed only.";
    }
    if (position && !take.shots.empty() && take.shots[0].kind == ShotKind::World) {
        const double metres = distanceBetween(*position, take.shots[0].at);
        if (metres > take.shots[0].rangeM) {
            const bool near = metres < 999.5;
            std::snprintf(buf, sizeof buf, near ? "Too far: %.0f m from the camera." : "Too far: %.1f km from the camera.",
                          near ? metres : metres / 1000);
            return buf;
        }
    }
    return "";
}

}  // namespace sd
