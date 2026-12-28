#include "controller.h"

#include <algorithm>
#include <cmath>

namespace sd {

namespace {

/** Bounds of the player's LOD distance setting, metres. */
constexpr double kMinMaxDistanceM = 20;
constexpr double kMaxMaxDistanceM = 500;
/**
 * The ground floor of a measuring play (`measure`), parked: low enough to reach a propeller's
 * spinner, which sits about 1 m up on a light aircraft.
 */
constexpr double kMeasureFloorM = 0.2;
/** Below this height, the runways around are looked up for the cue that waits for one to be left. */
constexpr double kNearRunwayFt = 2000;

std::string reply(int id, bool ok, const std::string& error) {
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", ok);
    if (!ok) w.kv("error", error);
    w.endObject();
    return out;
}

/** The simulator has been asked: the panel sends the same command again in a moment. */
std::string pendingReply(int id) {
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", true).kv("pending", true).endObject();
    return out;
}

/** The player's settings that come with `play` and `arm`. */
void readPlayOptions(const JsonValue& cmd, RunOptions& options) {
    if (const JsonValue* hold = cmd.get("holdSec")) {
        options.hasHold = hold->isNumber();
        options.holdSec = hold->asNumber();
    }
    if (const JsonValue* distance = cmd.get("maxDistanceM")) {
        options.maxDistanceM = std::min(kMaxMaxDistanceM, std::max(kMinMaxDistanceM, distance->asNumber()));
    }
}

const char* cueStateName(Cue::State state) {
    switch (state) {
        case Cue::State::Waiting: return "waiting";
        case Cue::State::Due: return "due";
        case Cue::State::Fired: return "fired";
        case Cue::State::Skipped: return "skipped";
    }
    return "waiting";
}

void writeTrigger(JsonWriter& w, const Trigger& trigger) {
    w.kv("on", triggerName(trigger.kind));
    if (triggerHasHeight(trigger.kind)) w.kv("heightFt", trigger.heightFt);
}

constexpr const char* kNoFolder = "The Shot Director work folder can't be used.";

}  // namespace

void Controller::setFolder(Folder* folder) {
    folder_ = folder;
    if (folder_) profiles_.load(*folder_);
}

FittedShape Controller::fittedShape(const AircraftInfo& aircraft) const {
    FittedShape fitted{aircraft.shape, false};
    if (!aircraft.hasEyepoint) return fitted;
    if (const FitProfile* p = profiles_.find(aircraftKey(aircraft.model, aircraft.title), aircraft.eyepoint)) {
        fitted.shape.lengthM = p->lengthM;
        fitted.shape.hasNose = true;
        fitted.shape.noseM = p->noseM;
        fitted.measured = true;
    }
    return fitted;
}

std::string Controller::fit(int id, const JsonValue& cmd, const Context& context, bool& statusChanged) {
    const AircraftInfo& aircraft = context.aircraft;
    const JsonValue* forget = cmd.get("forget");
    const bool forgetting = forget && forget->asBool();
    bool fitsNow = false;
    if (const JsonValue* list = cmd.get("profiles")) {
        // Shared profiles (a .sdfit file or share code): for any aircraft, flown now or not.
        if (!list->isArray() || list->items().empty()) return reply(id, false, "No aircraft measurements to keep.");
        if (list->items().size() > kMaxFitProfiles) {
            return reply(id, false, "Too many aircraft measurements at once: " + std::to_string(kMaxFitProfiles) +
                                        " at most.");
        }
        FitProfiles incoming;
        for (const JsonValue& item : list->items()) {
            FitProfile p;
            if (!readProfile(item, p)) {
                return reply(id, false, "Invalid measurement: the length must be 1 to 120 m, the nose within 120 m.");
            }
            incoming.set(p);
        }
        for (const FitProfile& p : incoming.all()) profiles_.set(p);
        // Whether one of them is for the aircraft flown now (same type and eyepoint): takes fit it.
        if (aircraft.known && aircraft.hasEyepoint) {
            fitsNow = incoming.find(aircraftKey(aircraft.model, aircraft.title), aircraft.eyepoint) != nullptr;
        }
        statusChanged = true;
    } else if (forgetting && (cmd.get("model") || cmd.get("title"))) {
        // Another aircraft's profile, named as `profiles` lists it.
        FitProfile p;
        std::string model;
        const JsonValue* modelValue = cmd.get("model");
        const JsonValue* titleValue = cmd.get("title");
        if (modelValue && modelValue->isString()) model = modelValue->asString();
        if (titleValue && titleValue->isString()) p.title = titleValue->asString();
        const JsonValue* e = cmd.get("eyepoint");
        if (!e || !e->isArray() || e->items().size() != 3) return reply(id, false, "Which aircraft? Give its eyepoint.");
        p.eyepoint = Vec3{e->items()[0].asNumber(), e->items()[1].asNumber(), e->items()[2].asNumber()};
        if (!profiles_.forget(aircraftKey(model, p.title), p.eyepoint)) return reply(id, false, "No such measurement.");
        statusChanged = true;
    } else {
        const std::string key = aircraftKey(aircraft.model, aircraft.title);
        if (!aircraft.known || key.empty()) return reply(id, false, "Load a flight first.");
        if (!aircraft.hasEyepoint) return reply(id, false, "The aircraft is still loading: try again in a moment.");
        if (forgetting) {
            statusChanged = profiles_.forget(key, aircraft.eyepoint);
        } else {
            const JsonValue* length = cmd.get("lengthM");
            const JsonValue* nose = cmd.get("noseM");
            FitProfile p{key, aircraft.eyepoint, length ? length->asNumber(-1) : -1, nose ? nose->asNumber(1e9) : 1e9,
                         aircraft.title.substr(0, kMaxAircraftTitle)};
            if (!length || !nose || !length->isNumber() || !nose->isNumber() ||
                !validMeasurement(p.lengthM, p.noseM)) {
                return reply(id, false, "Invalid measurement: the length must be 1 to 120 m, the nose within 120 m.");
            }
            profiles_.set(p);
            statusChanged = true;
        }
    }
    // Kept for this session even when the folder fails, so the player can still use it.
    if (!folder_ || !profiles_.save(*folder_)) return reply(id, false, "Not saved: " + std::string(kNoFolder));
    if (!cmd.get("profiles")) return reply(id, true, "");
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", true).kv("fitsNow", fitsNow).endObject();
    return out;
}

std::string Controller::listProfiles(int id) const {
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", true).key("profiles").beginArray();
    for (const FitProfile& p : profiles_.all()) writeProfile(w, p);
    w.endArray().endObject();
    return out;
}

std::string Controller::exportFile(int id, const JsonValue& cmd) {
    const JsonValue* file = cmd.get("file");
    const JsonValue* text = cmd.get("text");
    if (!file || !file->isString() || !isExportName(file->asString())) return reply(id, false, "Invalid file name.");
    if (!text || !text->isString() || text->asString().size() > kMaxFileBytes) {
        return reply(id, false, "Nothing to save, or too large.");
    }
    if (!folder_ || !folder_->ensureDir(kExportsDir)) return reply(id, false, kNoFolder);
    const std::string path = std::string(kExportsDir) + "/" + file->asString();
    if (!folder_->writeFile(path, text->asString())) return reply(id, false, "Could not write " + path + ".");
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", true).kv("file", path).endObject();
    return out;
}

std::string Controller::inbox(int id) {
    std::vector<InboxFile> files;
    std::vector<SkippedFile> skipped;
    if (!folder_ || !readInbox(*folder_, files, skipped)) return reply(id, false, kNoFolder);
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", true).key("files").beginArray();
    for (const InboxFile& f : files) w.beginObject().kv("name", f.name).kv("text", f.text).endObject();
    w.endArray().key("skipped").beginArray();
    for (const SkippedFile& f : skipped) w.beginObject().kv("name", f.name).kv("error", f.error).endObject();
    w.endArray().endObject();
    return out;
}

std::string Controller::listFolder(int id) {
    std::vector<std::string> inbox;
    std::vector<std::string> exports;
    if (!folder_ || !listTakeFiles(*folder_, kInboxDir, inbox) || !listTakeFiles(*folder_, kExportsDir, exports)) {
        return reply(id, false, kNoFolder);
    }
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", true).key("inbox").beginArray();
    for (const std::string& name : inbox) w.value(name);
    w.endArray().key("exports").beginArray();
    for (const std::string& name : exports) w.value(name);
    w.endArray().endObject();
    return out;
}

std::string Controller::airport(int id, const Context& context) {
    if (!context.simConnected || !context.aircraft.known) return reply(id, false, "Load a flight first.");
    const AirportFinder::State state = airports_.look(context.aircraft.position, context.wallSec);
    if (state == AirportFinder::State::Pending) return pendingReply(id);
    if (state == AirportFinder::State::Failed) return reply(id, false, "The simulator did not give its airports.");
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", true).key("airport");
    if (state == AirportFinder::State::None) {
        w.null().endObject();
        return out;
    }
    const Airport& a = airports_.airport();
    w.beginObject().kv("icao", a.icao).kv("name", a.name).kv("altitude", a.altitude).key("runways").beginArray();
    for (const Runway& r : a.runways) {
        const auto end = [&w](const char* key, const RunwayEnd& e) {
            w.key(key).beginObject().kv("name", e.name).kv("thresholdM", e.thresholdM).endObject();
        };
        w.beginObject().key("latitude").coordinate(r.latitude).key("longitude").coordinate(r.longitude);
        w.kv("heading", r.heading).kv("lengthM", r.lengthM).kv("widthM", r.widthM);
        end("primary", r.primary);
        end("secondary", r.secondary);
        w.endObject();
    }
    w.endArray().endObject().endObject();
    return out;
}

std::string Controller::groundHeights(int id, const JsonValue& cmd, const Context& context) {
    if (!context.simConnected || !context.aircraft.known) return reply(id, false, "Load a flight first.");
    const JsonValue* list = cmd.get("points");
    if (!list || !list->isArray() || list->items().empty() || list->items().size() > kMaxGroundPoints) {
        return reply(id, false, "Give 1 to " + std::to_string(kMaxGroundPoints) + " places.");
    }
    std::vector<GroundPoint> points;
    for (const JsonValue& p : list->items()) {
        const std::vector<JsonValue>& c = p.items();
        if (c.size() != 2 || !c[0].isNumber() || !c[1].isNumber() || std::fabs(c[0].asNumber()) > 90 ||
            std::fabs(c[1].asNumber()) > 180) {
            return reply(id, false, "Each place is a latitude and a longitude, in degrees.");
        }
        points.push_back(GroundPoint{c[0].asNumber(), c[1].asNumber()});
    }
    if (!ground_.measure(points, context.wallSec)) return pendingReply(id);
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", true).key("ground").beginArray();
    for (const double metres : ground_.heights()) w.value(metres);  // null where the simulator gave none
    w.endArray().endObject();
    return out;
}

std::string Controller::startTake(const Take& take, RunOptions options, const Context& context) {
    const AircraftInfo& aircraft = context.aircraft;
    const std::string mismatch =
        takeMismatch(take, aircraft.onGround, aircraft.groundSpeedKt, aircraft.model, &aircraft.position);
    if (!mismatch.empty()) return mismatch;
    // Our camera is placed from the eyepoint: until this aircraft's is read, it would be the
    // last aircraft's (or a guess), metres off along this one.
    bool movesCamera = false;
    for (const Shot& shot : take.shots) movesCamera = movesCamera || shot.kind != ShotKind::View;
    if (movesCamera && !aircraft.hasEyepoint) return "The aircraft is still loading: try again in a moment.";
    if (aircraft.wingspanM > 0) {
        const AircraftShape shape = fittedShape(aircraft).shape;
        options.hasAircraft = true;
        options.aircraft.wingspanM = aircraft.wingspanM;
        options.aircraft.lengthM = shape.lengthM;
        options.aircraft.hasNose = shape.hasNose;
        options.aircraft.noseM = shape.noseM;
        Points& points = options.aircraft.points;
        for (size_t i = 0; i < aircraft.engines.size() && i < static_cast<size_t>(kEngineCount); ++i) {
            points.has[i] = true;
            points.at[i] = aircraft.engines[i];
        }
        const AircraftGear& gear = aircraft.gear;
        points.has[kGearNose] = gear.known && gear.hasNose;
        points.at[kGearNose] = gear.nose;
        points.has[kGearLeft] = points.has[kGearRight] = gear.known;
        points.at[kGearLeft] = gear.left;
        points.at[kGearRight] = gear.right;
    }
    director_.play(take, options, context.camera, context.wallSec);
    return "";
}

// Cues --------------------------------------------------------------------------------------------

std::string Controller::arm(int id, const JsonValue& cmd, const Context& context) {
    if (!context.simConnected) return reply(id, false, "The simulator is not ready.");
    if (!context.aircraft.known) return reply(id, false, "Load a flight first.");
    const JsonValue* list = cmd.get("cues");
    if (!list || !list->isArray() || list->items().empty() || list->items().size() > kMaxCues) {
        return reply(id, false, "Give 1 to " + std::to_string(kMaxCues) + " cues.");
    }
    std::vector<Cue> cues;
    for (const JsonValue& item : list->items()) {
        const std::string which = "Cue " + std::to_string(cues.size() + 1) + ": ";
        Cue cue;
        const JsonValue* on = item.get("on");
        if (!on || !on->isString() || !triggerFromName(on->asString(), cue.trigger.kind)) {
            return reply(id, false, which + "unknown trigger.");
        }
        if (triggerHasHeight(cue.trigger.kind)) {
            const JsonValue* height = item.get("heightFt");
            cue.trigger.heightFt = height && height->isNumber() ? height->asNumber() : 0;
            if (!(cue.trigger.heightFt >= kMinTriggerHeightFt && cue.trigger.heightFt <= kMaxTriggerHeightFt)) {
                return reply(id, false, which + "the height must be 100 to 10000 ft.");
            }
        }
        const JsonValue* take = item.get("take");
        std::string error;
        if (!take || !parseTake(*take, cue.take, error)) return reply(id, false, which + "Invalid take: " + error);
        cues.push_back(cue);
    }
    cueOptions_ = RunOptions{};
    readPlayOptions(cmd, cueOptions_);
    cues_ = cues;
    watch_.reset();
    due_ = -1;
    ended_ = nullptr;
    armed_ = true;
    return reply(id, true, "");
}

void Controller::disarm(const char* why) {
    if (!armed_) return;
    armed_ = false;
    ended_ = why;
    due_ = -1;
    cues_.clear();
}

void Controller::flightEnded() { disarm("flightEnded"); }

void Controller::settle(Cue& cue, Cue::State state, const std::string& error) {
    cue.state = state;
    lastCue_.seq += 1;
    lastCue_.trigger = cue.trigger;
    lastCue_.title = cue.take.title;
    lastCue_.error = error;
}

bool Controller::onRunway(const FlightSignals& signals, const Context& context) {
    const bool needed = std::any_of(cues_.begin(), cues_.end(), [](const Cue& cue) {
        return cue.state == Cue::State::Waiting && cue.trigger.kind == TriggerKind::RunwayVacated;
    });
    if (!needed || signals.heightFt > kNearRunwayFt) return false;
    // `ON ANY RUNWAY` can stay off on a runway (spike S18), so its place says it. The search takes
    // seconds: it starts before the landing, and the last airport found answers meanwhile.
    airports_.look(context.aircraft.position, context.wallSec);
    return signals.onGround && isOnRunway(context.aircraft.position, airports_.airport());
}

bool Controller::onSignals(double simTimeSec, const FlightSignals& signals, const Context& context) {
    if (!armed_) return false;
    FlightSignals now = signals;
    now.onRunway = onRunway(signals, context);
    watch_.update(simTimeSec, now);
    bool changed = false;
    int fired = -1;
    for (size_t i = 0; i < cues_.size(); ++i) {
        Cue& cue = cues_[i];
        if (cue.state != Cue::State::Waiting || !watch_.fires(cue.trigger)) continue;
        changed = true;
        // Two at once: the first listed plays.
        if (fired >= 0) {
            settle(cue, Cue::State::Skipped, "Another cue fired at the same moment.");
            continue;
        }
        fired = static_cast<int>(i);
        cue.state = Cue::State::Due;
    }
    if (fired >= 0) {
        if (due_ >= 0) settle(cues_[static_cast<size_t>(due_)], Cue::State::Skipped, "The next cue came first.");
        due_ = fired;
        dueSince_ = simTimeSec;
    }
    if (due_ >= 0) {
        Cue& cue = cues_[static_cast<size_t>(due_)];
        const std::string error = startTake(cue.take, cueOptions_, context);
        if (error.empty()) {
            cueTake_ = true;
            settle(cue, Cue::State::Fired, "");
        } else if (simTimeSec - dueSince_ >= kCueWaitSec) {
            settle(cue, Cue::State::Skipped, error);
        }
        if (cue.state != Cue::State::Due) {
            due_ = -1;
            changed = true;
        }
    }
    bool left = false;
    for (const Cue& cue : cues_) left = left || cue.state == Cue::State::Waiting || cue.state == Cue::State::Due;
    if (!left) disarm("done");
    return changed;
}

void Controller::writeDirector(JsonWriter& w) const {
    w.key("director").beginObject().kv("armed", armed_);
    if (!armed_ && ended_) w.kv("ended", ended_);
    w.key("cues").beginArray();
    for (const Cue& cue : cues_) {
        w.beginObject();
        writeTrigger(w, cue.trigger);
        w.kv("title", cue.take.title).kv("state", cueStateName(cue.state)).endObject();
    }
    w.endArray().key("last");
    if (const CueRecord* last = lastCue()) {
        w.beginObject().kv("seq", last->seq);
        writeTrigger(w, last->trigger);
        w.kv("title", last->title).kv("ok", last->error.empty());
        if (!last->error.empty()) w.kv("error", last->error);
        w.endObject();
    } else {
        w.null();
    }
    w.endObject();
}

std::string Controller::handle(const char* json, size_t length, const Context& context, bool& statusChanged) {
    statusChanged = false;
    // CommBus payloads are C strings: stop at the first NUL.
    size_t len = 0;
    while (len < length && json[len] != '\0') ++len;
    JsonValue cmd;
    std::string error;
    if (!parseJson(json, len, cmd, &error) || !cmd.isObject()) return reply(0, false, "Malformed command.");
    const JsonValue* idValue = cmd.get("id");
    const int id = idValue ? static_cast<int>(idValue->asNumber()) : 0;
    const JsonValue* v = cmd.get("v");
    if (!v || static_cast<int>(v->asNumber()) != kProtocolVersion) {
        return reply(id, false, "This panel does not match the Shot Director module: reinstall the package.");
    }
    const JsonValue* opValue = cmd.get("op");
    const std::string op = opValue ? opValue->asString() : "";

    if (op == "status") {
        statusChanged = true;
        return reply(id, true, "");
    }
    if (op == "stop") {
        // Stop is the one key that always gives the view back: it ends what the cues would start too,
        // unless the take is one the player started themselves.
        const bool playing = director_.stop(context.wallSec);
        if (!playing && !armed_) return reply(id, false, "Nothing is playing.");
        if (armed_ && (!playing || cueTake_)) disarm("stopped");
        statusChanged = true;
        return reply(id, true, "");
    }
    if (op == "play") {
        if (!context.simConnected) return reply(id, false, "The simulator is not ready.");
        if (!context.aircraft.known) return reply(id, false, "Load a flight first.");
        const JsonValue* takeValue = cmd.get("take");
        Take take;
        if (!takeValue || !parseTake(*takeValue, take, error)) return reply(id, false, "Invalid take: " + error);
        RunOptions options;
        readPlayOptions(cmd, options);
        if (const JsonValue* measure = cmd.get("measure")) {
            if (measure->asBool() && context.aircraft.onGround) options.minAboveGroundM = kMeasureFloorM;
        }
        error = startTake(take, options, context);
        if (!error.empty()) return reply(id, false, error);
        cueTake_ = false;
        statusChanged = true;
        return reply(id, true, "");
    }
    if (op == "arm") {
        const std::string out = arm(id, cmd, context);
        statusChanged = armed_;
        return out;
    }
    if (op == "disarm") {
        disarm("stopped");
        statusChanged = true;
        return reply(id, true, "");
    }
    if (op == "export") return exportFile(id, cmd);
    if (op == "inbox") return inbox(id);
    if (op == "folder") return listFolder(id);
    if (op == "fit") return fit(id, cmd, context, statusChanged);
    if (op == "profiles") return listProfiles(id);
    if (op == "airport") return airport(id, context);
    if (op == "ground") return groundHeights(id, cmd, context);
    return reply(id, false, "Unknown command: " + op);
}

std::string Controller::statusJson(const Context& context) const {
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("v", kProtocolVersion).kv("module", SD_VERSION);
    w.key("sim").beginObject().kv("connected", context.simConnected).endObject();
    w.key("aircraft");
    if (context.aircraft.known) {
        const FittedShape fitted = fittedShape(context.aircraft);
        w.beginObject()
            .kv("title", context.aircraft.title)
            .kv("model", aircraftModel(context.aircraft.model))
            .kv("onGround", context.aircraft.onGround)
            .kv("groundSpeedKt", context.aircraft.groundSpeedKt)
            .key("position")
            .beginObject()
            .key("latitude")
            .coordinate(context.aircraft.position.latitude)
            .key("longitude")
            .coordinate(context.aircraft.position.longitude)
            .kv("altitude", context.aircraft.position.altitude)
            .endObject()
            .kv("headingDeg", context.aircraft.heading)
            .kv("wingspanM", context.aircraft.wingspanM)
            .kv("lengthM", fitted.shape.lengthM);
        if (fitted.shape.hasNose) w.kv("noseM", fitted.shape.noseM);
        w.kv("fit", fitted.measured ? "measured" : "estimated");
        if (context.aircraft.hasEyepoint) w.kv("eyeHeightM", context.aircraft.eyepoint.y);
        if (!context.aircraft.engines.empty()) {
            w.key("engines").beginArray();
            for (size_t i = 0; i < context.aircraft.engines.size() && i < static_cast<size_t>(kEngineCount); ++i) {
                const Vec3& e = context.aircraft.engines[i];
                w.beginArray().value(e.x).value(e.y).value(e.z).endArray();
            }
            w.endArray();
        }
        if (context.aircraft.gear.known) {
            const AircraftGear& gear = context.aircraft.gear;
            const auto point = [&w](const char* name, const Vec3& p) {
                w.key(name).beginArray().value(p.x).value(p.y).value(p.z).endArray();
            };
            w.key("gear").beginObject();
            if (gear.hasNose) point("nose", gear.nose);
            point("left", gear.left);
            point("right", gear.right);
            w.endObject();
        }
        bool counted = false;
        for (int n : context.aircraft.viewCounts) counted = counted || n > 0;
        if (counted) {
            w.key("views").beginObject();
            for (int t = 1; t <= 5; ++t)
                w.kv(viewTypeName(static_cast<ViewType>(t)), context.aircraft.viewCounts[t - 1]);
            w.endObject();
        }
        w.endObject();
    } else {
        w.null();
    }
    // The camera now: the simulator's `CAMERA STATE`, and the view it shows (null for none).
    w.key("camera").beginObject().kv("state", context.camera.state);
    const int state = context.camera.state;
    const bool showsView = state == 2 || state == 3 || state == 5;  // cockpit, external, fixed
    if (showsView && context.camera.viewType >= 1 && context.camera.viewType <= 5) {
        w.kv("view", viewTypeName(static_cast<ViewType>(context.camera.viewType)))
            .kv("index", context.camera.viewIndex);
    } else {
        w.key("view").null();
    }
    w.endObject();
    w.key("playing");
    if (const Run* run = director_.run()) {
        w.beginObject()
            .kv("takeId", run->take().id)
            .kv("title", run->take().title)
            .kv("elapsedSec", std::max(0.0, director_.elapsedSec()))
            .kv("durationSec", run->durationSec())
            .kv("scale", run->scale())
            .endObject();
    } else {
        w.null();
    }
    w.key("last");
    if (const EndRecord* last = director_.lastEnd()) {
        w.beginObject()
            .kv("seq", last->seq)
            .kv("takeId", last->takeId)
            .kv("reason", endReasonName(last->reason))
            .endObject();
    } else {
        w.null();
    }
    writeDirector(w);
    w.endObject();
    return out;
}

}  // namespace sd
