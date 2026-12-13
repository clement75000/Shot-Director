// Native tests of the module's core (no SimConnect, no SDK): the evaluator against the golden
// vectors generated from the TypeScript reference, the JSON reader/writer, the director's state
// machine and the command protocol.
//
//   cmake -S wasm -B wasm/build && cmake --build wasm/build && ctest --test-dir wasm/build
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "../src/core/controller.h"
#include "../src/core/director.h"
#include "../src/core/evaluator.h"
#include "../src/core/json.h"
#include "../src/core/take.h"

#ifndef SD_GOLDEN_PATH
#define SD_GOLDEN_PATH "wasm/tests/golden/vectors.json"
#endif

using namespace sd;

namespace {

int g_checks = 0;
int g_failures = 0;
const char* g_test = "";

#define CHECK(cond)                                                                        \
    do {                                                                                   \
        ++g_checks;                                                                        \
        if (!(cond)) {                                                                     \
            ++g_failures;                                                                  \
            std::printf("FAIL [%s] %s:%d: %s\n", g_test, __FILE__, __LINE__, #cond);       \
        }                                                                                  \
    } while (0)

#define CHECK_NEAR(a, b, tol)                                                                    \
    do {                                                                                         \
        ++g_checks;                                                                              \
        const double va_ = (a), vb_ = (b);                                                       \
        if (!(std::fabs(va_ - vb_) <= (tol))) {                                                  \
            ++g_failures;                                                                        \
            std::printf("FAIL [%s] %s:%d: %s = %.9g, expected %.9g\n", g_test, __FILE__, __LINE__, \
                        #a, va_, vb_);                                                           \
        }                                                                                        \
    } while (0)

bool readFile(const char* path, std::string& out) {
    FILE* f = std::fopen(path, "rb");
    if (!f) return false;
    char buf[65536];
    size_t n;
    while ((n = std::fread(buf, 1, sizeof buf, f)) > 0) out.append(buf, n);
    std::fclose(f);
    return true;
}

JsonValue parse(const std::string& text) {
    JsonValue v;
    std::string error;
    if (!parseJson(text.data(), text.size(), v, &error)) {
        std::printf("JSON error in test input: %s\n", error.c_str());
    }
    return v;
}

Vec3 vec(const JsonValue* v) {
    if (!v || v->items().size() != 3) return Vec3{};
    return Vec3{v->items()[0].asNumber(), v->items()[1].asNumber(), v->items()[2].asNumber()};
}

Pose poseOf(const JsonValue& v) {
    Pose p;
    p.latitude = v.get("latitude")->asNumber();
    p.longitude = v.get("longitude")->asNumber();
    p.altitude = v.get("altitude")->asNumber();
    p.altitudeAboveGround = v.get("altitudeAboveGround")->asNumber();
    p.heading = v.get("heading")->asNumber();
    p.groundSpeedKt = v.get("groundSpeedKt")->asNumber();
    return p;
}

RunOptions optionsOf(const JsonValue& v) {
    RunOptions o;
    if (const JsonValue* hold = v.get("holdSec")) {
        o.hasHold = true;
        o.holdSec = hold->asNumber();
    }
    if (const JsonValue* aircraft = v.get("aircraft")) {
        if (aircraft->isObject()) {
            o.hasAircraft = true;
            o.aircraft.wingspanM = aircraft->get("wingspanM")->asNumber();
            if (const JsonValue* length = aircraft->get("lengthM")) o.aircraft.lengthM = length->asNumber();
        }
    }
    if (const JsonValue* d = v.get("maxDistanceM")) o.maxDistanceM = d->asNumber();
    if (const JsonValue* g = v.get("minAboveGroundM")) o.minAboveGroundM = g->asNumber();
    return o;
}

const char* viewTypeName(ViewType t) {
    switch (t) {
        case ViewType::Pilot: return "pilot";
        case ViewType::Instrument: return "instrument";
        case ViewType::Quickview: return "quickview";
        case ViewType::ExternalQuickview: return "externalQuickview";
        case ViewType::Fixed: return "fixed";
    }
    return "?";
}

// ---------------------------------------------------------------------------------------------

void testGolden() {
    g_test = "golden";
    std::string text;
    if (!readFile(SD_GOLDEN_PATH, text)) {
        std::printf("FAIL cannot read %s\n", SD_GOLDEN_PATH);
        ++g_failures;
        return;
    }
    const JsonValue file = parse(text);
    const double tol = file.get("tolerance")->asNumber();
    const JsonValue* cases = file.get("cases");
    CHECK(cases && cases->items().size() >= 20);
    if (!cases) return;
    for (const JsonValue& c : cases->items()) {
        const std::string name = c.get("name")->asString();
        g_test = name.c_str();
        Take take;
        std::string error;
        const bool parsed = parseTake(*c.get("take"), take, error);
        if (!parsed) std::printf("  parse error: %s\n", error.c_str());
        CHECK(parsed);
        if (!parsed) continue;
        Run run(take, optionsOf(*c.get("options")));
        int failuresBefore = g_failures;
        for (const JsonValue& s : c.get("samples")->items()) {
            if (g_failures - failuresBefore > 5) break;  // one broken case should not flood the log
            const double t = s.get("t")->asNumber();
            const Frame f = run.frame(t, poseOf(*s.get("pose")));
            const JsonValue* expected = s.get("frame");
            if (expected->isNull()) {
                CHECK(f.kind == Frame::Kind::None);
                continue;
            }
            CHECK(f.shot == static_cast<int>(expected->get("shot")->asNumber()));
            if (expected->get("kind")->asString() == "view") {
                CHECK(f.kind == Frame::Kind::View);
                const JsonValue* view = expected->get("view");
                CHECK(view->get("type")->asString() == viewTypeName(f.viewType));
                CHECK(f.viewIndex == static_cast<int>(view->get("index")->asNumber()));
                continue;
            }
            CHECK(f.kind == Frame::Kind::Camera);
            const Vec3 p = vec(expected->get("position"));
            CHECK_NEAR(f.position.x, p.x, tol);
            CHECK_NEAR(f.position.y, p.y, tol);
            CHECK_NEAR(f.position.z, p.z, tol);
            CHECK_NEAR(f.pitch, expected->get("pitch")->asNumber(), tol);
            CHECK_NEAR(wrap180(f.heading - expected->get("heading")->asNumber()), 0.0, tol);
        }
    }
}

void testJson() {
    g_test = "json";
    JsonValue v;
    std::string error;
    const char* text = R"({"a":[1,2.5,-3e2],"b":{"c":"x\"y\u00e9\ud83d\ude00"},"d":true,"e":null})";
    CHECK(parseJson(text, std::strlen(text), v, &error));
    CHECK(v.isObject() && v.memberCount() == 4);
    CHECK(v.get("a")->items().size() == 3);
    CHECK_NEAR(v.get("a")->items()[2].asNumber(), -300.0, 0.0);
    CHECK(v.get("b")->get("c")->asString() == "x\"y\xC3\xA9\xF0\x9F\x98\x80");
    CHECK(v.get("d")->asBool());
    CHECK(v.get("e")->isNull());
    CHECK(v.get("missing") == nullptr);

    const char* bad[] = {"", "{", "[1,]", "{\"a\" 1}", "tru", "\"\\x\"", "1e", "-", "{} x", "\"\x01\""};
    for (const char* b : bad) {
        JsonValue out;
        error.clear();
        CHECK(!parseJson(b, std::strlen(b), out, &error));
        CHECK(!error.empty());
    }
    std::string deep(100, '[');
    deep += std::string(100, ']');
    CHECK(!parseJson(deep.data(), deep.size(), v, &error));

    std::string out;
    JsonWriter w(out);
    w.beginObject().kv("s", "a\"b\n").kv("n", 1.5).kv("i", 3).kv("t", true);
    w.key("arr").beginArray().value(1).value("x").null().endArray().endObject();
    CHECK(out == R"({"s":"a\"b\n","n":1.5,"i":3,"t":true,"arr":[1,"x",null]})");
    JsonValue back;
    CHECK(parseJson(out.data(), out.size(), back, &error));
}

const char* kOrbitTake =
    R"({"format":"shot-director/take","version":1,"id":"orbit","title":"Orbit","when":{},)"
    R"("fit":{"wingspanM":35.8,"lengthM":37.6,"scaleBy":"wingspan"},)"
    R"("shots":[{"kind":"orbit","durationSec":2,"radius":30,"height":4,"fromDeg":0,"toDeg":90}]})";

const char* kViewTake =
    R"({"format":"shot-director/take","version":1,"id":"seats","title":"Seats","when":{},)"
    R"("fit":{"wingspanM":35.8,"lengthM":37.6,"scaleBy":"none"},"holds":true,)"
    R"("shots":[{"kind":"view","durationSec":3,"view":{"type":"pilot","index":1}},)"
    R"({"kind":"view","durationSec":3,"view":{"type":"quickview","index":3}}]})";

Take takeOf(const char* json) {
    Take take;
    std::string error;
    if (!parseTake(parse(json), take, error)) std::printf("take error: %s\n", error.c_str());
    return take;
}

const Pose kParked{37.6188, -122.375, 7.1, 3.1, 284, 0};
const CameraReading kCockpit{2, 1, 0};
const CameraReading kOurs{7, 0, 0};

bool sameView(const CameraReading& a, const CameraReading& b) {
    return a.state == b.state && a.viewType == b.viewType && a.viewIndex == b.viewIndex;
}

int countKind(const std::vector<SimCommand>& out, SimCommand::Kind kind) {
    int n = 0;
    for (const SimCommand& c : out) n += c.kind == kind ? 1 : 0;
    return n;
}

void testDirectorFinishes() {
    g_test = "director: plays to the end and gives the view back";
    Director d;
    std::vector<SimCommand> out;
    d.play(takeOf(kOrbitTake), RunOptions{}, kCockpit, 0);
    CHECK(d.playing());
    d.onFrame(100, 0.0, kParked, kCockpit, out);  // our camera has not shown yet
    CHECK(countKind(out, SimCommand::Kind::Place6dof) == 1);
    // Relative to the eyepoint: orbit at 0 deg is 30 m ahead of the reference point.
    CHECK_NEAR(out[0].z, 30.0 - 15.0, 1e-6);
    out.clear();
    d.onFrame(101, 1.0, kParked, kOurs, out);
    CHECK(countKind(out, SimCommand::Kind::Place6dof) == 1);
    CHECK_NEAR(d.elapsedSec(), 1.0, 1e-9);
    out.clear();
    d.onFrame(102.5, 2.5, kParked, kOurs, out);
    CHECK(!d.playing());
    CHECK(countKind(out, SimCommand::Kind::WriteView) == 1);
    CHECK(out.size() == 1 && out[0].view.state == 2 && out[0].view.viewType == 1);
    CHECK(d.lastEnd() && d.lastEnd()->reason == EndReason::Finished && d.lastEnd()->seq == 1);
    out.clear();
    d.onTick(2.7, out);
    CHECK(out.empty());
    d.onTick(2.85, out);  // 300 ms rewrite
    CHECK(out.size() == 1);
    out.clear();
    d.onTick(3.5, out);  // 900 ms rewrite
    CHECK(out.size() == 1);
}

void testDirectorStops() {
    g_test = "director: stop on the next frame, or after 0.5 s";
    Director d;
    std::vector<SimCommand> out;
    CHECK(!d.stop(0));
    d.play(takeOf(kOrbitTake), RunOptions{}, kCockpit, 0);
    d.onFrame(10, 0.1, kParked, kOurs, out);
    CHECK(d.stop(0.2));
    out.clear();
    d.onFrame(10.1, 0.2, kParked, kOurs, out);
    CHECK(!d.playing());
    CHECK(d.lastEnd()->reason == EndReason::Stopped);
    CHECK(countKind(out, SimCommand::Kind::WriteView) == 1);

    // Paused simulator: no frames come, the wall clock ends it.
    d.play(takeOf(kOrbitTake), RunOptions{}, kCockpit, 5);
    d.stop(5.0);
    out.clear();
    d.onTick(5.4, out);
    CHECK(d.playing());
    d.onTick(5.5, out);
    CHECK(!d.playing());
    CHECK(d.lastEnd()->seq == 2);
}

void testDirectorViewPicked() {
    g_test = "director: a view picked by the player ends without giving back";
    Director d;
    std::vector<SimCommand> out;
    d.play(takeOf(kOrbitTake), RunOptions{}, kCockpit, 0);
    d.onFrame(0, 0, kParked, kOurs, out);
    out.clear();
    d.onFrame(0.5, 0.5, kParked, CameraReading{3, 4, 0}, out);
    CHECK(!d.playing());
    CHECK(d.lastEnd()->reason == EndReason::ViewPicked);
    CHECK(out.empty());
}

void testDirectorNotShown() {
    g_test = "director: our camera never shows (menu, replay)";
    Director d;
    std::vector<SimCommand> out;
    d.play(takeOf(kOrbitTake), RunOptions{}, kCockpit, 0);
    d.onFrame(0, 0.5, kParked, kCockpit, out);
    d.onFrame(1, 1.4, kParked, kCockpit, out);
    CHECK(d.playing());
    d.onFrame(1.2, 1.6, kParked, kCockpit, out);
    CHECK(!d.playing());
    CHECK(d.lastEnd()->reason == EndReason::NotShown);
}

void testDirectorViews() {
    g_test = "director: view shots, grace and adoption";
    Director d;
    std::vector<SimCommand> out;
    RunOptions o;
    o.hasHold = true;
    o.holdSec = 3;
    d.play(takeOf(kViewTake), o, CameraReading{3, 4, 1}, 0);
    d.onFrame(0, 0, kParked, CameraReading{3, 4, 1}, out);
    CHECK(out.size() == 1 && out[0].kind == SimCommand::Kind::WriteView);
    CHECK(out[0].view.state == 2 && out[0].view.viewType == 1 && out[0].view.viewIndex == 1);
    out.clear();
    d.onFrame(1, 1, kParked, CameraReading{3, 4, 1}, out);  // within grace: still switching
    CHECK(d.playing());
    d.onFrame(2, 2, kParked, CameraReading{2, 1, 2}, out);  // settled on a nearby seat: adopted
    CHECK(d.playing());
    d.onFrame(2.5, 2.5, kParked, CameraReading{2, 1, 2}, out);
    CHECK(d.playing());
    out.clear();
    d.onFrame(3.1, 3.1, kParked, CameraReading{2, 1, 2}, out);  // next shot: quickview 3
    CHECK(out.size() == 1 && out[0].view.viewType == 3 && out[0].view.viewIndex == 3);
    d.onFrame(4.7, 4.7, kParked, CameraReading{2, 3, 3}, out);  // grace over: adopted
    CHECK(d.playing());
    d.onFrame(4.8, 4.8, kParked, CameraReading{3, 4, 0}, out);  // player moved away
    CHECK(!d.playing());
    CHECK(d.lastEnd()->reason == EndReason::ViewPicked);
}

const char* kSeatToWindowTake =
    R"({"format":"shot-director/take","version":1,"id":"seats","title":"Seats","when":{},)"
    R"("fit":{"wingspanM":35.8,"lengthM":37.6,"scaleBy":"none"},"holds":true,)"
    R"("shots":[{"kind":"view","durationSec":3,"view":{"type":"pilot","index":4}},)"
    R"({"kind":"view","durationSec":3,"view":{"type":"fixed","index":13}}]})";

void testDirectorModeChange() {
    g_test = "director: a mode change shows its default view; ours is written again at once";
    Director d;
    std::vector<SimCommand> out;
    RunOptions o;
    o.hasHold = true;
    o.holdSec = 3;
    const CameraReading seat4{2, 1, 4};
    const CameraReading window13{5, 5, 13};
    d.play(takeOf(kSeatToWindowTake), o, seat4, 0);
    d.onFrame(0, 0, kParked, seat4, out);  // same mode as before: no frame rewrites
    d.onFrame(0.1, 0.1, kParked, seat4, out);
    out.clear();
    d.onFrame(1, 1, kParked, CameraReading{2, 1, 1}, out);  // seat 1 read in cockpit mode: not fought
    CHECK(out.empty());
    d.onFrame(2, 2, kParked, seat4, out);  // grace over: adopted

    d.onFrame(3.1, 3.1, kParked, seat4, out);  // next shot: window 13, in another mode
    CHECK(out.size() == 1 && sameView(out[0].view, window13));
    CHECK(d.settling());
    out.clear();
    // As logged live: the simulator reads ours for a frame, then falls back to fixed 0. The first
    // frame of the new mode is written again, to land with the fallback.
    d.onFrame(3.12, 3.12, kParked, window13, out);
    CHECK(out.size() == 1 && out[0].kind == SimCommand::Kind::WriteView && sameView(out[0].view, window13));
    out.clear();
    d.onFrame(3.14, 3.14, kParked, CameraReading{5, 5, 0}, out);  // fell back: written again at once
    CHECK(out.size() == 1 && sameView(out[0].view, window13));
    d.onFrame(3.16, 3.16, kParked, CameraReading{5, 5, 0}, out);  // the reading lags a frame
    d.onFrame(3.18, 3.18, kParked, window13, out);
    CHECK(out.size() == 2);
    d.onFrame(3.20, 3.20, kParked, CameraReading{5, 5, 0}, out);  // the third and last
    d.onFrame(3.22, 3.22, kParked, CameraReading{5, 5, 0}, out);  // capped: not fought
    CHECK(countKind(out, SimCommand::Kind::WriteView) == 3);
    out.clear();
    d.onTick(3.45, out);  // the 300 ms rewrite still comes
    CHECK(out.size() == 1);
    out.clear();
    d.onFrame(4.7, 4.7, kParked, window13, out);  // 1.5 s on: no longer watched
    CHECK(!d.settling());

    // The view given back at the end is watched too: seat 1 after window 13 fell back to seat 4.
    d.onFrame(6.1, 6.1, kParked, window13, out);
    CHECK(!d.playing() && d.lastEnd()->reason == EndReason::Finished);
    CHECK(out.size() == 1 && sameView(out[0].view, seat4));  // given back: seat 4, from before
    CHECK(d.settling());
    out.clear();
    d.onFrame(6.12, 6.12, kParked, seat4, out);  // the first cockpit frame: written again
    d.onFrame(6.14, 6.14, kParked, CameraReading{2, 1, 1}, out);  // fell back to seat 1
    CHECK(out.size() == 2 && sameView(out[0].view, seat4) && sameView(out[1].view, seat4));

    // A view the player picks is not fought.
    d.play(takeOf(kSeatToWindowTake), o, seat4, 10);
    out.clear();
    d.onFrame(20, 10, kParked, seat4, out);
    d.onFrame(20.1, 10.1, kParked, seat4, out);
    d.onFrame(22, 12, kParked, seat4, out);  // adopted
    d.onFrame(23.1, 13.1, kParked, seat4, out);  // window 13
    d.onFrame(25, 15, kParked, window13, out);  // adopted
    out.clear();
    d.onFrame(25.1, 15.1, kParked, CameraReading{3, 4, 0}, out);  // the player picks an outside view
    CHECK(!d.playing() && d.lastEnd()->reason == EndReason::ViewPicked);
    CHECK(!d.settling() && out.empty());
}

void testDirectorReplace() {
    g_test = "director: a new take replaces the one playing, keeping the view to give back";
    Director d;
    std::vector<SimCommand> out;
    d.play(takeOf(kOrbitTake), RunOptions{}, CameraReading{3, 4, 2}, 0);
    d.onFrame(0, 0, kParked, kOurs, out);
    d.play(takeOf(kOrbitTake), RunOptions{}, kOurs, 0.5);
    CHECK(d.lastEnd()->reason == EndReason::Replaced);
    CHECK(d.playing());
    out.clear();
    d.onFrame(10, 0.6, kParked, kOurs, out);
    d.onFrame(13, 3.6, kParked, kOurs, out);
    CHECK(!d.playing());
    const SimCommand& last = out.back();
    CHECK(last.kind == SimCommand::Kind::WriteView && last.view.state == 3 && last.view.viewIndex == 2);
}

std::string playCommand(const char* take, int id) {
    return std::string(R"({"v":1,"id":)") + std::to_string(id) + R"(,"op":"play","holdSec":4,"take":)" + take + "}";
}

void testController() {
    g_test = "controller";
    Director d;
    Controller c(d);
    Context ctx;
    bool changed = false;

    std::string r = c.handle("nope", 4, ctx, changed);
    CHECK(r == R"({"id":0,"ok":false,"error":"Malformed command."})");
    const char* wrongVersion = R"({"v":2,"id":7,"op":"status"})";
    r = c.handle(wrongVersion, std::strlen(wrongVersion), ctx, changed);
    CHECK(r.find(R"("id":7,"ok":false)") != std::string::npos);
    const char* status = R"({"v":1,"id":1,"op":"status"})";
    // Trailing NULs (CommBus strings) are ignored.
    r = c.handle(status, std::strlen(status) + 1, ctx, changed);
    CHECK(r == R"({"id":1,"ok":true})" && changed);

    std::string play = playCommand(kOrbitTake, 2);
    r = c.handle(play.c_str(), play.size(), ctx, changed);
    CHECK(r.find("The simulator is not ready.") != std::string::npos && !changed);
    ctx.simConnected = true;
    r = c.handle(play.c_str(), play.size(), ctx, changed);
    CHECK(r.find("Load a flight first.") != std::string::npos);

    ctx.aircraft.known = true;
    ctx.aircraft.title = "Cessna \"172\"";
    ctx.aircraft.wingspanM = 11;
    ctx.camera = kCockpit;
    const char* groundOnly =
        R"({"format":"shot-director/take","version":1,"id":"g","title":"G","when":{"onGround":false},)"
        R"("fit":{"wingspanM":35.8,"lengthM":37.6,"scaleBy":"wingspan"},)"
        R"("shots":[{"kind":"orbit","durationSec":2,"radius":30,"height":4,"fromDeg":0,"toDeg":90}]})";
    std::string mismatch = playCommand(groundOnly, 3);
    r = c.handle(mismatch.c_str(), mismatch.size(), ctx, changed);
    CHECK(r.find("Only in flight.") != std::string::npos);
    std::string invalid = playCommand(R"({"format":"x"})", 4);
    r = c.handle(invalid.c_str(), invalid.size(), ctx, changed);
    CHECK(r.find("Invalid take: take.format") != std::string::npos);

    r = c.handle(play.c_str(), play.size(), ctx, changed);
    CHECK(r == R"({"id":2,"ok":true})" && changed);
    CHECK(d.playing());
    const std::string s = c.statusJson(ctx);
    JsonValue sv = parse(s);
    CHECK(sv.get("v")->asNumber() == 1);
    CHECK(sv.get("sim")->get("connected")->asBool());
    CHECK(sv.get("aircraft")->get("title")->asString() == "Cessna \"172\"");
    CHECK(sv.get("playing")->get("takeId")->asString() == "orbit");
    CHECK_NEAR(sv.get("playing")->get("scale")->asNumber(), 11.0 / 35.8, 1e-5);
    CHECK(sv.get("last")->isNull());

    const char* stop = R"({"v":1,"id":5,"op":"stop"})";
    r = c.handle(stop, std::strlen(stop), ctx, changed);
    CHECK(r == R"({"id":5,"ok":true})");
    std::vector<SimCommand> out;
    d.onFrame(0, 0, kParked, kOurs, out);
    CHECK(!d.playing());
    sv = parse(c.statusJson(ctx));
    CHECK(sv.get("playing")->isNull());
    CHECK(sv.get("last")->get("reason")->asString() == "stopped");
    r = c.handle(stop, std::strlen(stop), ctx, changed);
    CHECK(r.find("Nothing is playing.") != std::string::npos);
    const char* unknown = R"({"v":1,"id":6,"op":"dance"})";
    r = c.handle(unknown, std::strlen(unknown), ctx, changed);
    CHECK(r.find("Unknown command: dance") != std::string::npos);
}

}  // namespace

int main() {
    testGolden();
    testJson();
    testDirectorFinishes();
    testDirectorStops();
    testDirectorViewPicked();
    testDirectorNotShown();
    testDirectorViews();
    testDirectorModeChange();
    testDirectorReplace();
    testController();
    std::printf("%d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
