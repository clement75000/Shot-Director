#include "controller.h"

#include <algorithm>

namespace sd {

namespace {

/** Bounds of the player's LOD distance setting, metres. */
constexpr double kMinMaxDistanceM = 20;
constexpr double kMaxMaxDistanceM = 500;

std::string reply(int id, bool ok, const std::string& error) {
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("id", id).kv("ok", ok);
    if (!ok) w.kv("error", error);
    w.endObject();
    return out;
}

}  // namespace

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
        if (!director_.stop(context.wallSec)) return reply(id, false, "Nothing is playing.");
        statusChanged = true;
        return reply(id, true, "");
    }
    if (op == "play") {
        if (!context.simConnected) return reply(id, false, "The simulator is not ready.");
        if (!context.aircraft.known) return reply(id, false, "Load a flight first.");
        const JsonValue* takeValue = cmd.get("take");
        Take take;
        if (!takeValue || !parseTake(*takeValue, take, error)) return reply(id, false, "Invalid take: " + error);
        const std::string mismatch =
            takeMismatch(take, context.aircraft.onGround, context.aircraft.groundSpeedKt, context.aircraft.model);
        if (!mismatch.empty()) return reply(id, false, mismatch);
        RunOptions options;
        if (const JsonValue* hold = cmd.get("holdSec")) {
            options.hasHold = hold->isNumber();
            options.holdSec = hold->asNumber();
        }
        if (const JsonValue* distance = cmd.get("maxDistanceM")) {
            options.maxDistanceM = std::min(kMaxMaxDistanceM, std::max(kMinMaxDistanceM, distance->asNumber()));
        }
        if (context.aircraft.wingspanM > 0) {
            options.hasAircraft = true;
            options.aircraft.wingspanM = context.aircraft.wingspanM;
            options.aircraft.lengthM = context.aircraft.shape.lengthM;
            options.aircraft.hasNose = context.aircraft.shape.hasNose;
            options.aircraft.noseM = context.aircraft.shape.noseM;
        }
        director_.play(take, options, context.camera, context.wallSec);
        statusChanged = true;
        return reply(id, true, "");
    }
    return reply(id, false, "Unknown command: " + op);
}

std::string Controller::statusJson(const Context& context) const {
    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("v", kProtocolVersion).kv("module", SD_VERSION);
    w.key("sim").beginObject().kv("connected", context.simConnected).endObject();
    w.key("aircraft");
    if (context.aircraft.known) {
        w.beginObject()
            .kv("title", context.aircraft.title)
            .kv("model", aircraftModel(context.aircraft.model))
            .kv("onGround", context.aircraft.onGround)
            .kv("groundSpeedKt", context.aircraft.groundSpeedKt)
            .kv("wingspanM", context.aircraft.wingspanM)
            .kv("lengthM", context.aircraft.shape.lengthM);
        if (context.aircraft.shape.hasNose) w.kv("noseM", context.aircraft.shape.noseM);
        w.endObject();
    } else {
        w.null();
    }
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
    w.endObject();
    return out;
}

}  // namespace sd
