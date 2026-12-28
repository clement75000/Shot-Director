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

#include "../src/core/aircraft.h"
#include "../src/core/airport.h"
#include "../src/core/controller.h"
#include "../src/core/director.h"
#include "../src/core/evaluator.h"
#include "../src/core/files.h"
#include "../src/core/fit_profiles.h"
#include "../src/core/json.h"
#include "../src/core/motion.h"
#include "../src/core/take.h"
#include "../src/core/triggers.h"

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
    if (const JsonValue* pitch = v.get("pitch")) p.pitch = pitch->asNumber();
    if (const JsonValue* bank = v.get("bank")) p.bank = bank->asNumber();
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
            if (const JsonValue* nose = aircraft->get("noseM")) {
                o.aircraft.hasNose = true;
                o.aircraft.noseM = nose->asNumber();
            }
            if (const JsonValue* points = aircraft->get("points")) {
                for (int i = 0; i < kPointCount; ++i) {
                    const JsonValue* p = points->get(kPointNames[i]);
                    if (!p || p->items().size() != 3) continue;
                    o.aircraft.points.has[i] = true;
                    o.aircraft.points.at[i] = Vec3{p->items()[0].asNumber(), p->items()[1].asNumber(),
                                                   p->items()[2].asNumber()};
                }
            }
        }
    }
    if (const JsonValue* d = v.get("maxDistanceM")) o.maxDistanceM = d->asNumber();
    if (const JsonValue* g = v.get("minAboveGroundM")) o.minAboveGroundM = g->asNumber();
    return o;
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
            if (expected->get("kind")->asString() == "tooClose") {
                CHECK(f.kind == Frame::Kind::TooClose);
                continue;
            }
            if (expected->get("kind")->asString() == "passed") {
                CHECK(f.kind == Frame::Kind::Passed);
                continue;
            }
            if (expected->get("kind")->asString() == "outOfRange") {
                CHECK(f.kind == Frame::Kind::OutOfRange);
                continue;
            }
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
            CHECK_NEAR(wrap180(f.bank - expected->get("bank")->asNumber()), 0.0, tol);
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

const char* kFixedTake =
    R"({"format":"shot-director/take","version":2,"id":"roadside","title":"Roadside","when":{},)"
    R"("fit":{"wingspanM":35.8,"lengthM":37.6,"noseM":17.5,"scaleBy":"none"},)"
    R"("shots":[{"kind":"fixed","durationSec":8,"anchor":{"ahead":0,"side":-40,"up":4,"aboveGround":true}}]})";

void testDirectorOutOfRing() {
    g_test = "director: a fixed camera has the range its take needs, and ends the take past it";
    std::vector<SimCommand> out;
    {
        Director d;  // 40 m out, inside the 55 m ring: plays to its end
        d.play(takeOf(kFixedTake), RunOptions{}, kCockpit, 0);
        d.onFrame(0, 0, kParked, kCockpit, out);
        d.onFrame(1, 1, kParked, kOurs, out);
        CHECK(d.playing());
        d.onFrame(8.5, 8.5, kParked, kOurs, out);
        CHECK(!d.playing() && d.lastEnd()->reason == EndReason::Finished);
    }
    {
        Director d;  // 40 m out with a 30 m ring: the ring does not end it
        RunOptions options;
        options.maxDistanceM = 30;
        d.play(takeOf(kFixedTake), options, kCockpit, 0);
        d.onFrame(0, 0, kParked, kCockpit, out);
        d.onFrame(1, 1, kParked, kOurs, out);
        CHECK(d.playing());
        d.onFrame(8.5, 8.5, kParked, kOurs, out);
        CHECK(!d.playing() && d.lastEnd()->reason == EndReason::Finished);
    }
    {
        Director d;  // the aircraft goes away without passing the camera: the view comes back
        std::string ahead = kFixedTake;
        ahead.replace(ahead.find("\"ahead\":0"), 9, "\"ahead\":20");
        d.play(takeOf(ahead.c_str()), RunOptions{}, kCockpit, 0);
        d.onFrame(0, 0, kParked, kCockpit, out);
        d.onFrame(1, 1, kParked, kOurs, out);
        CHECK(d.playing());
        Pose away = kParked;
        const WorldPoint w = toWorld(kParked, Vec3{0, 0, -60});
        away.latitude = w.latitude;
        away.longitude = w.longitude;
        out.clear();
        d.onFrame(2, 2, away, kOurs, out);
        CHECK(!d.playing() && d.lastEnd()->reason == EndReason::OutOfRing);
        CHECK(std::string(endReasonName(EndReason::OutOfRing)) == "outOfRing");
        CHECK(countKind(out, SimCommand::Kind::WriteView) == 1);
    }
    {
        Director d;  // the aircraft rolls 60 m past the camera: the shot is over, not lost
        d.play(takeOf(kFixedTake), RunOptions{}, kCockpit, 0);
        out.clear();
        d.onFrame(0, 0, kParked, kCockpit, out);
        d.onFrame(1, 1, kParked, kOurs, out);
        CHECK(d.playing());
        Pose by = kParked;  // 20 m on: the camera is behind, 45 m out
        const WorldPoint b = toWorld(kParked, Vec3{0, 0, 20});
        by.latitude = b.latitude;
        by.longitude = b.longitude;
        d.onFrame(3, 3, by, kOurs, out);
        CHECK(d.playing());
        Pose past = kParked;
        const WorldPoint p = toWorld(kParked, Vec3{0, 0, 60});
        past.latitude = p.latitude;
        past.longitude = p.longitude;
        d.onFrame(4, 4, past, kOurs, out);
        CHECK(!d.playing() && d.lastEnd()->reason == EndReason::Finished);
    }
}

void testDirectorTooClose() {
    g_test = "director: a fixed camera the aircraft reaches ends the take";
    std::vector<SimCommand> out;
    // 6 m right of the reference and 2 m ahead: under an A320's right engine.
    const char* kUnderEngine =
        R"({"format":"shot-director/take","version":2,"id":"engine-cam","title":"Engine cam","when":{},)"
        R"("fit":{"wingspanM":35.8,"lengthM":37.6,"noseM":17.5,"scaleBy":"none"},)"
        R"("shots":[{"kind":"fixed","durationSec":8,"anchor":{"ahead":2,"side":6,"up":1,"aboveGround":true}}]})";
    Director d;
    d.play(takeOf(kUnderEngine), RunOptions{}, kCockpit, 0);
    d.onFrame(0, 0, kParked, kCockpit, out);
    CHECK(!d.playing() && d.lastEnd()->reason == EndReason::TooClose);
    CHECK(std::string(endReasonName(EndReason::TooClose)) == "tooClose");
    CHECK(countKind(out, SimCommand::Kind::WriteView) == 1);

    Outline o;  // the same rules as evaluator.ts
    o.spanM = 35.8;
    o.lengthM = 37.6;
    o.noseM = 18;
    o.halfHeightM = 7.52;
    CHECK(insideOutline(Vec3{6, -2, 2}, o));
    CHECK(insideOutline(Vec3{0, 0, 18.5}, o));
    CHECK(insideOutline(Vec3{5, 1, -17}, o));
    CHECK(!insideOutline(Vec3{16, -1.5, 14}, o));
    CHECK(!insideOutline(Vec3{20, -1.5, -4}, o));
    CHECK(!insideOutline(Vec3{6, 20, 2}, o));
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
    // Then the player picks seat 3: a second other view is theirs, not fought, nor by the timed
    // rewrites.
    out.clear();
    d.onFrame(6.16, 6.16, kParked, CameraReading{2, 1, 3}, out);
    CHECK(out.empty() && !d.settling());
    d.onTick(6.5, out);
    d.onTick(7.1, out);
    CHECK(out.empty());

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

    // During a view shot's grace too: a second other view in the new mode ends the take.
    d.play(takeOf(kSeatToWindowTake), o, seat4, 30);
    d.onFrame(40, 30, kParked, seat4, out);
    d.onFrame(42, 32, kParked, seat4, out);  // adopted
    d.onFrame(43.1, 33.1, kParked, seat4, out);  // window 13
    out.clear();
    d.onFrame(43.12, 33.12, kParked, window13, out);
    d.onFrame(43.14, 33.14, kParked, CameraReading{5, 5, 0}, out);  // the fallback: written again
    CHECK(out.size() == 2);
    out.clear();
    d.onFrame(43.2, 33.2, kParked, CameraReading{5, 5, 7}, out);  // the player picks window 7
    CHECK(!d.playing() && d.lastEnd()->reason == EndReason::ViewPicked);
    CHECK(out.empty() && !d.settling());
    d.onTick(33.5, out);
    CHECK(out.empty());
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
    ctx.aircraft.model = "TT:ATCCOM.AC_MODEL C172.0.text";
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
    // Until the aircraft's eyepoint is read, a camera move would be placed from another one's.
    r = c.handle(play.c_str(), play.size(), ctx, changed);
    CHECK(r.find("still loading") != std::string::npos && !d.playing());
    ctx.aircraft.hasEyepoint = true;
    ctx.aircraft.eyepoint = Vec3{0, 1, 1.5};

    r = c.handle(play.c_str(), play.size(), ctx, changed);
    CHECK(r == R"({"id":2,"ok":true})" && changed);
    CHECK(d.playing());
    const std::string s = c.statusJson(ctx);
    JsonValue sv = parse(s);
    CHECK(sv.get("v")->asNumber() == 1);
    CHECK(sv.get("sim")->get("connected")->asBool());
    CHECK(sv.get("aircraft")->get("title")->asString() == "Cessna \"172\"");
    CHECK(sv.get("aircraft")->get("model")->asString() == "C172");
    CHECK(sv.get("playing")->get("takeId")->asString() == "orbit");
    CHECK_NEAR(sv.get("playing")->get("scale")->asNumber(), 11.0 / 35.8, 1e-5);
    CHECK(sv.get("last")->isNull());
    // The camera now, and no view counts until the simulator gives them.
    CHECK(sv.get("camera")->get("state")->asNumber() == kCockpit.state);
    CHECK(sv.get("camera")->get("view")->asString() == "pilot");
    CHECK(sv.get("camera")->get("index")->asNumber() == kCockpit.viewIndex);
    CHECK(sv.get("aircraft")->get("views") == nullptr);
    ctx.aircraft.viewCounts[0] = 6;
    ctx.aircraft.viewCounts[4] = 13;
    ctx.camera = kOurs;
    sv = parse(c.statusJson(ctx));
    CHECK(sv.get("aircraft")->get("views")->get("pilot")->asNumber() == 6);
    CHECK(sv.get("aircraft")->get("views")->get("fixed")->asNumber() == 13);
    CHECK(sv.get("aircraft")->get("views")->get("instrument")->asNumber() == 0);
    CHECK(sv.get("camera")->get("view")->isNull());
    ctx.camera = kCockpit;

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

/** A work folder in memory: "dir/name" -> text, plus the folders made. */
class MemoryFolder : public Folder {
public:
    std::vector<std::string> dirs;
    std::vector<std::pair<std::string, std::string>> files;
    bool canMakeDirs = true;

    bool ensureDir(const std::string& dir) override {
        for (const std::string& d : dirs) {
            if (d == dir) return true;
        }
        if (!canMakeDirs) return false;
        dirs.push_back(dir);
        return true;
    }
    bool writeFile(const std::string& path, const std::string& text) override {
        for (auto& f : files) {
            if (f.first == path) {
                f.second = text;
                return true;
            }
        }
        files.emplace_back(path, text);
        return true;
    }
    bool listFiles(const std::string& dir, std::vector<std::string>& names) override {
        names.clear();
        for (const auto& f : files) {
            if (f.first.compare(0, dir.size() + 1, dir + "/") == 0) names.push_back(f.first.substr(dir.size() + 1));
        }
        return true;
    }
    bool readFile(const std::string& path, size_t maxBytes, std::string& text) override {
        for (const auto& f : files) {
            if (f.first == path) {
                if (f.second.size() > maxBytes) return false;
                text = f.second;
                return true;
            }
        }
        return false;
    }
};

void testFiles() {
    g_test = "files: export to Exports, import from Inbox";
    CHECK(isExportName("my-orbit-1.sdtake") && isExportName("pack.sdpack"));
    CHECK(!isExportName("-x.sdtake") && !isExportName(".sdtake") && !isExportName("A.sdtake"));
    CHECK(!isExportName("../x.sdtake") && !isExportName("x.txt") && !isExportName("x.SDTAKE"));
    CHECK(!isExportName(std::string(65, 'a') + ".sdtake") && isExportName(std::string(64, 'a') + ".sdtake"));
    CHECK(isTakeFileName("From Friend.SDTAKE") && !isTakeFileName("notes.txt"));
    CHECK(isExportName("a20n-fit.sdfit") && !isExportName(".sdfit") && isTakeFileName("A20N.SDFIT"));
    CHECK(!isExportName(std::string(65, 'a') + ".sdfit") && isExportName(std::string(64, 'a') + ".sdfit"));
    CHECK(isExportName("a310-views.sdviews") && !isExportName(".sdviews") && isTakeFileName("A310.SDVIEWS"));

    Director d;
    Controller c(d);
    Context ctx;
    bool changed = false;
    const char* save = R"({"v":1,"id":5,"op":"export","file":"my-orbit.sdtake","text":"{\"a\":1}\n"})";
    std::string r = c.handle(save, std::strlen(save), ctx, changed);
    CHECK(r.find("can't be used") != std::string::npos);  // no folder yet

    MemoryFolder folder;
    c.setFolder(&folder);
    r = c.handle(save, std::strlen(save), ctx, changed);
    CHECK(r == R"({"id":5,"ok":true,"file":"Exports/my-orbit.sdtake"})");
    CHECK(folder.files.size() == 1 && folder.files[0].second == "{\"a\":1}\n");
    const char* badName = R"({"v":1,"id":6,"op":"export","file":"../evil.sdtake","text":"x"})";
    r = c.handle(badName, std::strlen(badName), ctx, changed);
    CHECK(r.find("Invalid file name.") != std::string::npos && folder.files.size() == 1);

    folder.files.emplace_back("Inbox/b.sdpack", "{\"pack\":true}");
    folder.files.emplace_back("Inbox/A.SDTAKE", "{\"take\":\"a\"}");
    folder.files.emplace_back("Inbox/readme.txt", "ignored");
    folder.files.emplace_back("Inbox/huge.sdtake", std::string(kMaxFileBytes + 1, ' '));
    const char* inbox = R"({"v":1,"id":7,"op":"inbox"})";
    r = c.handle(inbox, std::strlen(inbox), ctx, changed);
    JsonValue reply;
    CHECK(parseJson(r.c_str(), r.size(), reply, nullptr));
    const JsonValue* files = reply.get("files");
    const JsonValue* skipped = reply.get("skipped");
    CHECK(reply.get("ok") && reply.get("ok")->asBool());
    CHECK(files && files->items().size() == 2 && skipped && skipped->items().size() == 1);
    if (files && files->items().size() == 2) {
        CHECK(files->items()[0].get("name")->asString() == "A.SDTAKE");
        CHECK(files->items()[0].get("text")->asString() == "{\"take\":\"a\"}");
        CHECK(files->items()[1].get("name")->asString() == "b.sdpack");
    }
    if (skipped && skipped->items().size() == 1) CHECK(skipped->items()[0].get("name")->asString() == "huge.sdtake");

    // `folder` lists names only: the huge file is counted, the text file is not.
    const char* list = R"({"v":1,"id":8,"op":"folder"})";
    r = c.handle(list, std::strlen(list), ctx, changed);
    CHECK(r == R"({"id":8,"ok":true,"inbox":["A.SDTAKE","b.sdpack","huge.sdtake"],"exports":["my-orbit.sdtake"]})");

    MemoryFolder locked;
    locked.canMakeDirs = false;
    c.setFolder(&locked);
    r = c.handle(inbox, std::strlen(inbox), ctx, changed);
    CHECK(r.find("can't be used") != std::string::npos);
}

void testFormatVersions() {
    g_test = "take: version 2 needs the nose, version 1 gets the A320's";
    Take take;
    std::string error;
    const char* v2 =
        R"({"format":"shot-director/take","version":2,"id":"o","title":"O","when":{},)"
        R"("fit":{"wingspanM":10,"lengthM":8,"noseM":2.25,"scaleBy":"wingspan"},)"
        R"("shots":[{"kind":"orbit","durationSec":2,"radius":30,"height":4,"fromDeg":0,"toDeg":90}]})";
    CHECK(parseTake(parse(v2), take, error));
    CHECK_NEAR(take.fit.noseM, 2.25, 1e-12);
    CHECK(parseTake(parse(kOrbitTake), take, error));  // version 1
    CHECK_NEAR(take.fit.noseM, 17.48, 1e-12);
    std::string noNose = v2;
    noNose.replace(noNose.find(R"("noseM":2.25,)"), std::strlen(R"("noseM":2.25,)"), "");
    CHECK(!parseTake(parse(noNose.c_str()), take, error));
    CHECK(error.find("take.fit.noseM") != std::string::npos);
    std::string v7 = v2;
    v7.replace(v7.find(R"("version":2)"), std::strlen(R"("version":2)"), R"("version":7)");
    CHECK(!parseTake(parse(v7.c_str()), take, error));

    // Version 3: points of interest.
    const char* v3 =
        R"({"format":"shot-director/take","version":3,"id":"e","title":"E","when":{},)"
        R"("fit":{"wingspanM":35.8,"lengthM":37.6,"noseM":17.5,"scaleBy":"wingspan",)"
        R"("points":{"engine1":[-5.75,-1.5,3],"engine4":[1,2,3]}},)"
        R"("shots":[{"kind":"path","durationSec":4,"near":"engine1","keys":[[-9,-1,10],[-12,1,16]]}]})";
    CHECK(parseTake(parse(v3), take, error));
    CHECK(take.fit.points.has[0] && !take.fit.points.has[1] && take.fit.points.has[3]);
    CHECK_NEAR(take.fit.points.at[0].x, -5.75, 1e-12);
    CHECK(take.shots[0].near == 0);
    std::string badNear = v3;
    badNear.replace(badNear.find(R"("near":"engine1")"), std::strlen(R"("near":"engine1")"), R"("near":"wing")");
    CHECK(!parseTake(parse(badNear.c_str()), take, error));
    CHECK(error.find("near") != std::string::npos);
    std::string badPoint = v3;
    badPoint.replace(badPoint.find(R"([1,2,3])"), std::strlen(R"([1,2,3])"), R"([1,2])");
    CHECK(!parseTake(parse(badPoint.c_str()), take, error));
    CHECK(error.find("take.fit.points.engine4") != std::string::npos);

    // Version 5: the gear is among them.
    const char* v5 =
        R"({"format":"shot-director/take","version":5,"id":"g","title":"G","when":{},)"
        R"("fit":{"wingspanM":35.8,"lengthM":37.6,"noseM":17.5,"scaleBy":"wingspan",)"
        R"("points":{"gearNose":[0,-2.9,12.3],"gearRight":[4.25,-3,-0.2]}},)"
        R"("shots":[{"kind":"path","durationSec":4,"near":"gearRight","keys":[[8,-1,-8],[6,-1,-4]]}]})";
    CHECK(parseTake(parse(v5), take, error));
    CHECK(take.fit.points.has[kGearNose] && !take.fit.points.has[kGearLeft] && take.fit.points.has[kGearRight]);
    CHECK(take.shots[0].near == kGearRight);

    // Version 4: a view says what it shows; the module plays the type and index.
    const char* v4 =
        R"({"format":"shot-director/take","version":4,"id":"r","title":"R","when":{},)"
        R"("fit":{"wingspanM":35.8,"lengthM":37.6,"noseM":17.5,"scaleBy":"none"},)"
        R"("shots":[{"kind":"view","durationSec":3,"view":{"type":"fixed","index":12,"role":"window-left"}}]})";
    CHECK(parseTake(parse(v4), take, error));
    CHECK(take.shots[0].viewType == ViewType::Fixed && take.shots[0].viewIndex == 12);
    std::string badRole = v4;
    badRole.replace(badRole.find(R"("window-left")"), std::strlen(R"("window-left")"), R"("cabin")");
    CHECK(!parseTake(parse(badRole.c_str()), take, error));
    CHECK(error.find("view.role") != std::string::npos);
}

void testAircraftBinding() {
    g_test = "take: bound to aircraft types";
    CHECK(aircraftModel(" a20n ") == "A20N");
    CHECK(aircraftModel("TT:ATCCOM.AC_MODEL_A20N.0.text") == "A20N");
    CHECK(aircraftModel("TT:ATCCOM.AC_MODEL C172.0.text") == "C172");
    CHECK(aircraftModel("ATCCOM.AC_MODEL A310") == "A310");
    Take take;
    std::string error;
    const char* bound =
        R"({"format":"shot-director/take","version":2,"id":"b","title":"B","when":{"aircraft":["A20N","a320"]},)"
        R"("fit":{"wingspanM":35.8,"lengthM":37.6,"noseM":17.5,"scaleBy":"none"},)"
        R"("shots":[{"kind":"view","durationSec":3,"view":{"type":"pilot","index":1}}]})";
    CHECK(parseTake(parse(bound), take, error));
    CHECK(take.when.aircraft.size() == 2 && take.when.aircraft[1] == "A320");
    CHECK(takeMismatch(take, true, 0, "A20N").empty());
    CHECK(takeMismatch(take, true, 0, "TT:ATCCOM.AC_MODEL_A320.0.text").empty());
    CHECK(takeMismatch(take, true, 0, "FDCT") == "Only for the A20N, A320.");
    CHECK(takeMismatch(take, true, 0, "") == "Only for the A20N, A320.");
    std::string none = bound;
    none.replace(none.find(R"(["A20N","a320"])"), std::strlen(R"(["A20N","a320"])"), "[]");
    CHECK(!parseTake(parse(none.c_str()), take, error));
}

void testFitProfiles() {
    g_test = "fit profiles: measured aircraft, kept in the work folder";
    CHECK(aircraftKey("TT:ATCCOM.AC_MODEL_A20N.0.text", "x") == "model:A20N");
    CHECK(aircraftKey("", "  My Glider ") == "title:My Glider");
    CHECK(aircraftKey("", "  ").empty());
    CHECK(validMeasurement(37, 13.6));
    CHECK(!validMeasurement(0.5, 0));
    CHECK(!validMeasurement(121, 0));
    CHECK(!validMeasurement(10, -121));
    CHECK(!validMeasurement(std::nan(""), 0));

    FitProfiles profiles;
    const Vec3 fbw{-0.53, 1.33, 13.33};
    profiles.set(FitProfile{"model:A20N", fbw, 37, 13.6, "FlyByWire A320neo"});
    CHECK(profiles.find("model:A20N", Vec3{-0.5, 1.3, 13.4}) != nullptr);  // same eyepoint, rounded
    CHECK(profiles.find("model:A20N", Vec3{0, 2.5, 15}) == nullptr);      // another A320neo
    CHECK(profiles.find("model:C172", fbw) == nullptr);
    CHECK(profiles.find("", fbw) == nullptr);
    profiles.set(FitProfile{"model:A20N", fbw, 37.2, 13.5, "FlyByWire A320neo"});  // measured again: replaced
    CHECK(profiles.all().size() == 1);
    CHECK_NEAR(profiles.find("model:A20N", fbw)->noseM, 13.5, 1e-12);

    // Through a file: what is written reads back; bad entries are left out.
    FitProfiles copy;
    CHECK(copy.fromJson(profiles.toJson()));
    CHECK(copy.all().size() == 1);
    CHECK_NEAR(copy.all()[0].lengthM, 37.2, 1e-9);
    CHECK_NEAR(copy.all()[0].eyepoint.z, 13.33, 1e-9);
    CHECK(copy.all()[0].title == "FlyByWire A320neo");
    CHECK(copy.fromJson(R"({"v":1,"profiles":[{"key":"model:C172","eyepoint":[0,1,0],"lengthM":8.2,"noseM":2.4},)"
                        R"({"key":"model:BAD","eyepoint":[0,1],"lengthM":8,"noseM":2},)"
                        R"({"key":"model:BIG","eyepoint":[0,1,0],"lengthM":500,"noseM":2}]})"));
    CHECK(copy.all().size() == 1 && copy.all()[0].key == "model:C172");
    CHECK(!copy.fromJson(R"({"v":2,"profiles":[]})"));
    CHECK(!copy.fromJson("nope"));
    CHECK(copy.all().empty());

    CHECK(profiles.forget("model:A20N", fbw));
    CHECK(!profiles.forget("model:A20N", fbw));
    for (size_t i = 0; i <= kMaxFitProfiles; ++i) {
        profiles.set(FitProfile{"title:" + std::to_string(i), fbw, 10, 2, ""});
    }
    CHECK(profiles.all().size() == kMaxFitProfiles);
    CHECK(profiles.all()[0].key == "title:1");  // the oldest went

    // As the protocol and .sdfit files carry them: `model` and/or `title`, not the key.
    FitProfile shared;
    CHECK(readProfile(parse(R"({"model":" a20n ","title":"FBW","eyepoint":[0,1.3,13],"lengthM":38,"noseM":13.6})"),
                      shared));
    CHECK(shared.key == "model:A20N" && shared.title == "FBW" && std::fabs(shared.eyepoint.y - 1.3) < 1e-12);
    std::string written;
    JsonWriter w(written);
    writeProfile(w, shared);
    CHECK(written == R"({"model":"A20N","title":"FBW","eyepoint":[0,1.3,13],"lengthM":38,"noseM":13.6})");
    CHECK(readProfile(parse(R"({"title":"My glider","eyepoint":[0,1,0],"lengthM":7,"noseM":2})"), shared));
    CHECK(shared.key == "title:My glider");
    written.clear();
    JsonWriter w2(written);
    writeProfile(w2, shared);
    CHECK(written == R"({"title":"My glider","eyepoint":[0,1,0],"lengthM":7,"noseM":2})");
    const char* bad[] = {
        R"({"eyepoint":[0,1,0],"lengthM":7,"noseM":2})",                          // no aircraft
        R"({"model":"C172","eyepoint":[0,1],"lengthM":7,"noseM":2})",             // short eyepoint
        R"({"model":"C172","eyepoint":[0,1,3000],"lengthM":7,"noseM":2})",        // far eyepoint
        R"({"model":"C172","eyepoint":[0,1,0],"lengthM":0.5,"noseM":2})",         // too short
        R"({"model":"C172","eyepoint":[0,1,0],"lengthM":7})",                     // no nose
        R"({"model":7,"eyepoint":[0,1,0],"lengthM":7,"noseM":2})",                // not text
        R"({"model":"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456","eyepoint":[0,1,0],"lengthM":7,"noseM":2})",
    };
    for (const char* b : bad) CHECK(!readProfile(parse(b), shared));
    CHECK(shared.key == "title:My glider");  // unchanged by what failed
}

void testControllerFit() {
    g_test = "controller: measuring the aircraft";
    Director d;
    Controller c(d);
    MemoryFolder folder;
    c.setFolder(&folder);
    Context ctx;
    ctx.simConnected = true;
    bool changed = false;
    auto send = [&](const char* json) { return c.handle(json, std::strlen(json), ctx, changed); };

    const char* measure = R"({"v":1,"id":1,"op":"fit","lengthM":37,"noseM":13.6})";
    CHECK(send(measure).find("Load a flight first.") != std::string::npos);
    ctx.aircraft.known = true;
    ctx.aircraft.model = "A20N";
    ctx.aircraft.wingspanM = 35.8;
    ctx.aircraft.shape = AircraftShape{37.59, true, 15.83};
    CHECK(send(measure).find("still loading") != std::string::npos);
    ctx.aircraft.hasEyepoint = true;
    ctx.aircraft.eyepoint = Vec3{-0.53, 1.33, 13.33};

    JsonValue sv = parse(c.statusJson(ctx));
    CHECK(sv.get("aircraft")->get("fit")->asString() == "estimated");
    CHECK_NEAR(sv.get("aircraft")->get("noseM")->asNumber(), 15.83, 1e-9);

    CHECK(send(R"({"v":1,"id":2,"op":"fit","lengthM":0.2,"noseM":1})").find("Invalid measurement") !=
          std::string::npos);
    CHECK(send(R"({"v":1,"id":3,"op":"fit","noseM":1})").find("Invalid measurement") != std::string::npos);
    CHECK(send(measure) == R"({"id":1,"ok":true})" && changed);
    sv = parse(c.statusJson(ctx));
    CHECK(sv.get("aircraft")->get("fit")->asString() == "measured");
    CHECK_NEAR(sv.get("aircraft")->get("eyeHeightM")->asNumber(), 1.33, 1e-9);
    CHECK_NEAR(sv.get("aircraft")->get("lengthM")->asNumber(), 37, 1e-9);
    CHECK_NEAR(sv.get("aircraft")->get("noseM")->asNumber(), 13.6, 1e-9);
    CHECK(folder.files.size() == 1 && folder.files[0].first == kFitProfilesFile);

    // Kept: a new module (a new session) reads it from the folder.
    Director d2;
    Controller c2(d2);
    c2.setFolder(&folder);
    CHECK(c2.fittedShape(ctx.aircraft).measured);
    CHECK_NEAR(c2.fittedShape(ctx.aircraft).shape.noseM, 13.6, 1e-9);
    // Not on another aircraft of the type with its eyepoint elsewhere.
    AircraftInfo asobo = ctx.aircraft;
    asobo.eyepoint = Vec3{0, 2.5, 15};
    CHECK(!c2.fittedShape(asobo).measured);
    CHECK_NEAR(c2.fittedShape(asobo).shape.noseM, 15.83, 1e-9);

    // Takes fit to the measurement: an A320 take made with nose 13.6 plays as made.
    const char* take =
        R"({"format":"shot-director/take","version":2,"id":"m","title":"M","when":{},)"
        R"("fit":{"wingspanM":35.8,"lengthM":37,"noseM":13.6,"scaleBy":"wingspan"},)"
        R"("shots":[{"kind":"orbit","durationSec":2,"radius":30,"height":4,"fromDeg":0,"toDeg":90}]})";
    ctx.camera = kCockpit;
    std::string play = playCommand(take, 4);
    CHECK(c.handle(play.c_str(), play.size(), ctx, changed) == R"({"id":4,"ok":true})");
    CHECK(d.run() != nullptr && std::fabs(d.run()->scale() - 1) < 1e-9);

    // The engines read go to the evaluator as points of interest, and out in the status.
    ctx.aircraft.engines = {Vec3{-5.75, -1.5, 3}, Vec3{5.75, -1.5, 3}};
    CHECK(c.handle(play.c_str(), play.size(), ctx, changed) == R"({"id":4,"ok":true})");
    CHECK(d.run()->options().aircraft.points.has[0] && d.run()->options().aircraft.points.has[1]);
    CHECK(!d.run()->options().aircraft.points.has[2]);
    CHECK_NEAR(d.run()->options().aircraft.points.at[1].x, 5.75, 1e-12);
    sv = parse(c.statusJson(ctx));
    CHECK(sv.get("aircraft")->get("engines")->items().size() == 2);
    CHECK_NEAR(sv.get("aircraft")->get("engines")->items()[0].items()[0].asNumber(), -5.75, 1e-9);

    // So does the gear, once it is known.
    CHECK(!sv.get("aircraft")->get("gear"));
    CHECK(!d.run()->options().aircraft.points.has[kGearLeft]);
    ctx.aircraft.gear.known = true;
    ctx.aircraft.gear.left = Vec3{-4.27, -2.92, -3.96};
    ctx.aircraft.gear.right = Vec3{4.27, -2.92, -3.96};
    CHECK(c.handle(play.c_str(), play.size(), ctx, changed) == R"({"id":4,"ok":true})");
    CHECK(!d.run()->options().aircraft.points.has[kGearNose]);  // a tail wheel
    CHECK_NEAR(d.run()->options().aircraft.points.at[kGearLeft].x, -4.27, 1e-12);
    sv = parse(c.statusJson(ctx));
    CHECK(!sv.get("aircraft")->get("gear")->get("nose"));
    CHECK_NEAR(sv.get("aircraft")->get("gear")->get("right")->items()[2].asNumber(), -3.96, 1e-9);

    // A measuring play lowers the ground floor while parked (checked through the run's options).
    std::string probe = playCommand(take, 5);
    probe.insert(probe.size() - 1, R"(,"measure":true)");
    CHECK(c.handle(probe.c_str(), probe.size(), ctx, changed) == R"({"id":5,"ok":true})");
    CHECK_NEAR(d.run()->options().minAboveGroundM, 0.2, 1e-12);
    CHECK(c.handle(play.c_str(), play.size(), ctx, changed) == R"({"id":4,"ok":true})");
    CHECK_NEAR(d.run()->options().minAboveGroundM, kMinAboveGroundM, 1e-12);
    ctx.aircraft.onGround = false;  // in flight the floor stays
    CHECK(c.handle(probe.c_str(), probe.size(), ctx, changed) == R"({"id":5,"ok":true})");
    CHECK_NEAR(d.run()->options().minAboveGroundM, kMinAboveGroundM, 1e-12);
    ctx.aircraft.onGround = true;

    CHECK(send(R"({"v":1,"id":6,"op":"fit","forget":true})") == R"({"id":6,"ok":true})" && changed);
    CHECK(parse(c.statusJson(ctx)).get("aircraft")->get("fit")->asString() == "estimated");
    CHECK(send(R"({"v":1,"id":7,"op":"fit","forget":true})") == R"({"id":7,"ok":true})" && !changed);

    // Shared profiles: kept for any aircraft, listed back, and forgotten by name.
    CHECK(send(R"({"v":1,"id":8,"op":"fit","profiles":[)"
               R"({"model":"C172","title":"Cessna Skyhawk","eyepoint":[0,0.9,-0.3],"lengthM":8.3,"noseM":2.8}]})") ==
              R"({"id":8,"ok":true,"fitsNow":false})" &&
          changed);
    CHECK(send(R"({"v":1,"id":9,"op":"fit","profiles":[)"
               R"({"model":"A20N","eyepoint":[-0.53,1.33,13.33],"lengthM":38,"noseM":13.6}]})") ==
          R"({"id":9,"ok":true,"fitsNow":true})");
    sv = parse(c.statusJson(ctx));
    CHECK(sv.get("aircraft")->get("fit")->asString() == "measured");
    CHECK_NEAR(sv.get("aircraft")->get("lengthM")->asNumber(), 38, 1e-9);
    JsonValue listed = parse(send(R"({"v":1,"id":10,"op":"profiles"})"));
    CHECK(listed.get("ok")->asBool() && listed.get("profiles")->items().size() == 2);
    CHECK(listed.get("profiles")->items()[0].get("title")->asString() == "Cessna Skyhawk");
    CHECK(listed.get("profiles")->items()[1].get("model")->asString() == "A20N");
    // One bad entry keeps none of them.
    CHECK(send(R"({"v":1,"id":11,"op":"fit","profiles":[)"
               R"({"model":"B738","eyepoint":[0,2,15],"lengthM":39.5,"noseM":17},{"model":"X","lengthM":3}]})")
              .find("Invalid measurement") != std::string::npos);
    CHECK(send(R"({"v":1,"id":12,"op":"fit","profiles":[]})").find("No aircraft") != std::string::npos);
    CHECK(c.profiles().all().size() == 2);
    CHECK(send(R"({"v":1,"id":13,"op":"fit","forget":true,"model":"C172","eyepoint":[0,0.9,-0.3]})") ==
              R"({"id":13,"ok":true})" &&
          changed);
    CHECK(send(R"({"v":1,"id":14,"op":"fit","forget":true,"model":"C172","eyepoint":[0,0.9,-0.3]})")
              .find("No such measurement") != std::string::npos);
    CHECK(c.profiles().all().size() == 1);

    // Without a work folder it still applies, for this session, and says it wasn't saved.
    Director d3;
    Controller c3(d3);
    bool ch = false;
    CHECK(c3.handle(measure, std::strlen(measure), ctx, ch).find("Not saved") != std::string::npos && ch);
    CHECK(c3.fittedShape(ctx.aircraft).measured);
}

void testAircraftShape() {
    g_test = "aircraft: shape estimated from the simulator's readings";
    AircraftReadings r;
    CHECK(estimateShape(r).lengthM == 0);  // wingspan unknown
    CHECK(!estimateShape(r).hasNose);

    // Flight Design CT, as read live: one engine (a propeller) in the nose.
    r.wingspanM = 8.5;
    r.engineType = static_cast<int>(EngineType::Piston);
    CHECK_NEAR(estimateShape(r).lengthM, 8.5 * 0.75, 1e-9);
    CHECK(!estimateShape(r).hasNose);  // no eyepoint yet
    r.hasEyepoint = true;
    r.eyepoint = Vec3{-0.27, 0.15, -0.24};
    r.engines = {Vec3{0, 0.09, 1.49}};
    AircraftShape ct = estimateShape(r);
    CHECK(ct.hasNose);
    CHECK_NEAR(ct.noseM, 2.19, 1e-9);

    // MSFS 2020's own aircraft, read live and then measured with Measure (2026-12-15). Without a
    // propeller in the nose, the eyepoint doesn't place it: the 747's is 10.5 m behind the nose,
    // the CJ4's is in the cabin, behind the reference point.
    struct Measured {
        const char* name;
        AircraftReadings readings;
        double noseM;
    };
    const int jet = static_cast<int>(EngineType::Jet);
    const int turboprop = static_cast<int>(EngineType::Turboprop);
    const Measured measured[] = {
        {"A320neo", {35.8, jet, true, Vec3{-0.53, 1.33, 13.33}, {Vec3{-5.75, -1.5, 3}, Vec3{5.75, -1.5, 3}}}, 16.3},
        {"747-8i", {68.45, jet, true, Vec3{-0.61, 3.35, 19.8},
                    {Vec3{-21, -2, 2}, Vec3{-12, -3, 8}, Vec3{12, -3, 8}, Vec3{21, -2, 2}}}, 30.3},
        {"CJ4", {15.48, jet, true, Vec3{-0.4, 1.02, -4.99}, {Vec3{-1.6, 0.8, -5.5}, Vec3{1.6, 0.8, -5.5}}}, 6.7},
        {"TBM 930", {12.16, turboprop, true, Vec3{-0.37, 0.67, 1.13}, {Vec3{0, 0.2, 3.63}}}, 4.3},
        // Not used to choose 0.42, and the worst: its nose is at 0.50 of its 55.0 m, and its
        // length is estimated 63.1 m.
        {"787-8", {60.14, jet, true, Vec3{-0.61, 3.35, -5.52}, {Vec3{-9.6, -1.5, 4}, Vec3{9.6, -1.5, 4}}}, 27.7},
    };
    for (const Measured& m : measured) {
        const AircraftShape s = estimateShape(m.readings);
        if (!(s.hasNose && std::fabs(s.noseM - m.noseM) < 1.5)) {
            std::printf("  %s: nose estimated %.2f m, measured %.2f m\n", m.name, s.noseM, m.noseM);
            CHECK(false);
        }
    }
    const AircraftShape a320 = estimateShape(measured[0].readings);
    CHECK_NEAR(a320.lengthM, 37.59, 1e-9);
    CHECK_NEAR(a320.noseM, 0.42 * 37.59, 1e-9);
    CHECK_NEAR(estimateShape(measured[3].readings).noseM, 4.33, 1e-9);  // its propeller

    // On the A320, the presets (made on one) fit its size as made.
    Fit fit;
    AircraftSize size{measured[0].readings.wingspanM, a320.lengthM, a320.hasNose, a320.noseM, {}};
    const FitTransform f = fitTo(fit, true, size);
    CHECK_NEAR(f.x, 1, 1e-9);
    CHECK_NEAR(f.z, 1, 1e-3);
}

void testAircraftGear() {
    g_test = "aircraft: the gear, from the aircraft's files or estimated";
    AircraftReadings r;
    CHECK(!findGear(r, AircraftShape{}).known);

    // The TBM 930's engine as read live (3.63 m ahead): its wheels come from its files.
    r.wingspanM = 12.16;
    r.engineType = static_cast<int>(EngineType::Turboprop);
    r.hasEyepoint = true;
    r.engines = {Vec3{0, 0.24, 3.63}};
    AircraftGear gear = findGear(r, estimateShape(r));
    CHECK(gear.known && !gear.estimated && gear.hasNose);
    CHECK_NEAR(gear.nose.z, 2.65, 1e-9);
    CHECK_NEAR(gear.right.x, 1.95, 1e-9);
    CHECK_NEAR(gear.left.x, -1.95, 1e-9);

    // The XCub and the NXCub read the same but for their third wheel.
    AircraftReadings cub;
    cub.wingspanM = 10.45;
    cub.engineType = static_cast<int>(EngineType::Piston);
    cub.engines = {Vec3{0, -0.06, 2.01}};
    cub.hasStance = true;
    cub.tailDragger = true;
    CHECK(!findGear(cub, AircraftShape{}).hasNose);
    CHECK_NEAR(findGear(cub, AircraftShape{}).right.z, 0.59, 1e-9);
    cub.tailDragger = false;
    CHECK(findGear(cub, AircraftShape{}).hasNose);

    // Another aircraft waits for how it stands, then is estimated from its shape
    // (here the 787-8's, whose files can't be read).
    AircraftReadings other;
    other.wingspanM = 60.14;
    other.engineType = static_cast<int>(EngineType::Jet);
    other.engines = {Vec3{-9.6, -1.5, 4}, Vec3{9.6, -1.5, 4}};
    AircraftShape shape;
    shape.lengthM = 55;
    shape.hasNose = true;
    shape.noseM = 27.7;
    CHECK(!findGear(other, shape).known);
    other.hasStance = true;
    other.cgHeightM = 5;
    gear = findGear(other, shape);
    CHECK(gear.known && gear.estimated && gear.hasNose);
    CHECK_NEAR(gear.right.y, -5.35, 1e-9);
    CHECK_NEAR(gear.right.z, -4.95, 1e-9);
    CHECK_NEAR(gear.nose.z, 27.7 - 8.25, 1e-9);
    other.tailDragger = true;
    CHECK(!findGear(other, shape).hasNose && findGear(other, shape).right.z > 0);

    // A glider or a helicopter has no such gear.
    other.engineType = static_cast<int>(EngineType::None);
    CHECK(!findGear(other, shape).known);
}

void testFixedAttitude() {
    g_test = "evaluator: a fixed camera stays where it was put when the aircraft is nose up or banked";
    // Level, the aircraft's axes are the level ones.
    const Vec3 same = levelToBody(kParked, Vec3{3, -2, -30});
    CHECK(std::abs(same.x - 3) < 1e-9 && std::abs(same.y + 2) < 1e-9 && std::abs(same.z + 30) < 1e-9);
    // 10 degrees nose up, 30 m behind and 2.5 m under the reference point (a tailwheel aircraft
    // rolling past a roadside camera): in its own axes the camera is above its belly line.
    Pose noseUp = kParked;
    noseUp.pitch = 10;
    const Vec3 b = levelToBody(noseUp, Vec3{0, -2.5, -30});
    CHECK(std::abs(b.y - 2.75) < 0.01 && std::abs(b.z + 29.98) < 0.01);
    // Turned back the way the simulator does (pitch, then bank), it is where it was put.
    noseUp.bank = 20;
    const Vec3 v{-14, -3, -40};
    const Vec3 c = levelToBody(noseUp, v);
    const double rad = 3.14159265358979323846 / 180;
    const double t = noseUp.pitch * rad, k = noseUp.bank * rad;
    const double x1 = c.x * std::cos(k) + c.y * std::sin(k), y1 = -c.x * std::sin(k) + c.y * std::cos(k);
    const Vec3 back{x1, y1 * std::cos(t) + c.z * std::sin(t), -y1 * std::sin(t) + c.z * std::cos(t)};
    CHECK(std::abs(back.x - v.x) < 1e-9 && std::abs(back.y - v.y) < 1e-9 && std::abs(back.z - v.z) < 1e-9);
    const Vec3 same2 = bodyToLevel(noseUp, c);
    CHECK(std::abs(same2.x - v.x) < 1e-9 && std::abs(same2.y - v.y) < 1e-9 && std::abs(same2.z - v.z) < 1e-9);
}

void testLevelCamera() {
    g_test = "a level camera is sent with the bank the simulator needs";
    // Right wing down 25 degrees, straight and level otherwise: seen from behind, the simulator
    // needs 25 to the right, which is positive for it (spike S13: it was sent -(-25)).
    Pose banked = kParked;
    banked.bank = 25;
    double pitch = 0, bank = 0, heading = 0;
    levelAttitude(banked, 0, 0, pitch, bank, heading);
    CHECK(std::abs(pitch) < 1e-9 && std::abs(heading) < 1e-9 && std::abs(bank + 25) < 1e-9);

    const std::string orbit =
        R"({"format":"shot-director/take","version":6,"id":"lv","title":"Level","when":{},)"
        R"("fit":{"wingspanM":35.8,"lengthM":37.6,"noseM":17.5,"scaleBy":"none"},"shots":[{"kind":"orbit",)"
        R"("durationSec":5,"radius":30,"height":0,"fromDeg":180,"toDeg":180)";
    std::vector<SimCommand> out;
    Director level;
    level.play(takeOf((orbit + R"(,"level":true}]})").c_str()), RunOptions{}, kCockpit, 0);
    banked.altitudeAboveGround = 500;
    level.onFrame(0, 0, banked, kCockpit, out);
    CHECK(countKind(out, SimCommand::Kind::Place6dof) == 1);
    CHECK(!out.empty() && std::abs(out.back().bank - 25) < 1e-9);
    out.clear();
    Director rigid;
    rigid.play(takeOf((orbit + "}]}").c_str()), RunOptions{}, kCockpit, 0);
    rigid.onFrame(0, 0, banked, kCockpit, out);
    CHECK(!out.empty() && out.back().bank == 0);

    Take take;
    std::string error;
    CHECK(!parseTake(parse((orbit + R"(,"level":false}]})").c_str()), take, error));
}

void testWorldCamera() {
    g_test = "a world camera: its range, and how it ends";
    const WorldPoint ahead = toWorld(kParked, Vec3{30, 0, 40});
    char json[512];
    std::snprintf(json, sizeof json,
                  R"({"format":"shot-director/take","version":6,"id":"w","title":"World","when":{},)"
                  R"("fit":{"wingspanM":35.8,"lengthM":37.6,"noseM":17.5,"scaleBy":"none"},"shots":[{"kind":"world",)"
                  R"("durationSec":20,"at":{"latitude":%.9f,"longitude":%.9f,"altitude":%.3f},"rangeM":100}]})",
                  ahead.latitude, ahead.longitude, ahead.altitude);
    const Take take = takeOf(json);
    CHECK(take.shots.size() == 1 && take.shots[0].kind == ShotKind::World && take.shots[0].rangeM == 100);

    const auto movedBy = [](double z) {
        const WorldPoint p = toWorld(kParked, Vec3{0, 0, z});
        Pose pose = kParked;
        pose.latitude = p.latitude;
        pose.longitude = p.longitude;
        return pose;
    };
    const auto placeOf = [](const Pose& p) { return WorldPoint{p.latitude, p.longitude, p.altitude}; };
    const WorldPoint here = placeOf(kParked), back = placeOf(movedBy(-300)), far = placeOf(movedBy(-2400));
    CHECK(takeMismatch(take, true, 0, "").empty());
    CHECK(takeMismatch(take, true, 0, "", &here).empty());
    CHECK(takeMismatch(take, true, 0, "", &back) == "Too far: 341 m from the camera.");
    CHECK(takeMismatch(take, true, 0, "", &far) == "Too far: 2.4 km from the camera.");

    std::vector<SimCommand> out;
    Director d;
    d.play(take, RunOptions{}, kCockpit, 0);
    d.onFrame(0, 0, kParked, kCockpit, out);
    CHECK(d.playing());
    d.onFrame(1, 1, movedBy(100), kOurs, out);  // past the 55 m ring: the range is its own
    CHECK(d.playing());
    d.onFrame(2, 2, movedBy(160), kOurs, out);
    CHECK(!d.playing() && d.lastEnd()->reason == EndReason::Finished);

    Director missed;
    out.clear();
    missed.play(take, RunOptions{}, kCockpit, 0);
    missed.onFrame(0, 0, movedBy(-300), kCockpit, out);
    CHECK(!missed.playing() && missed.lastEnd()->reason == EndReason::OutOfRange);
    CHECK(std::string(endReasonName(EndReason::OutOfRange)) == "outOfRange");
    CHECK(countKind(out, SimCommand::Kind::WriteView) == 1);

    // Across the date line, two places close by are close by.
    CHECK(std::abs(distanceBetween(WorldPoint{0, 179.9995, 0}, WorldPoint{0, -179.9995, 0}) - 111.19) < 0.1);
}

}  // namespace

// ---- airport spots

const WorldPoint kSchiphol{52.3, 4.76, 100};

/** A runway `north` metres north of Schiphol's fake reference point, east to west. */
Runway runwayAt(double northM, double lengthM = 3000) {
    Runway r;
    r.latitude = kSchiphol.latitude + northM / 111194.9;
    r.longitude = kSchiphol.longitude;
    r.heading = 90;
    r.lengthM = lengthM;
    r.widthM = 45;
    r.primary.name = "09";
    r.secondary.name = "27";
    return r;
}

void testAirportFinder() {
    g_test = "airport finder";
    CHECK(runwayName(9, 0) == "09");
    CHECK(runwayName(18, 2) == "18R");
    CHECK(runwayName(36, 3) == "36C");
    CHECK(runwayName(37, 0) == "N" && runwayName(44, 4) == "NWW");
    CHECK(runwayName(0, 0).empty() && runwayName(99, 1).empty());

    // To the nearest point of the runway: beside it, and past its end.
    Airport a;
    a.runways.push_back(runwayAt(500));
    CHECK_NEAR(distanceToRunways(kSchiphol, a), 500, 0.5);
    const Pose here{kSchiphol.latitude, kSchiphol.longitude, 0, 0, 0, 0, 0, 0};
    CHECK_NEAR(distanceToRunways(toWorld(here, Vec3{2000, 0, 500}), a), 500, 1);

    // On it: along its length, across its width.
    CHECK(!isOnRunway(kSchiphol, a) && !isOnRunway(kSchiphol, Airport{}));
    CHECK(isOnRunway(toWorld(here, Vec3{1490, 0, 520}), a) && !isOnRunway(toWorld(here, Vec3{1510, 0, 500}), a));
    CHECK(!isOnRunway(toWorld(here, Vec3{0, 0, 525}), a));

    using State = AirportFinder::State;
    using Ask = AirportFinder::Ask;
    AirportFinder f;
    CHECK(f.next(0) == Ask::Nothing);
    CHECK(f.look(kSchiphol, 0) == State::Pending);
    CHECK(f.next(0) == Ask::List);
    CHECK(f.next(0.1) == Ask::Nothing);  // asked once
    // A helipad next to the aircraft, the big airport further out, and one out of reach.
    f.listed("EHAM", kSchiphol.latitude + 0.03, kSchiphol.longitude);
    f.listed("HELI", kSchiphol.latitude + 0.001, kSchiphol.longitude);
    f.listed("EHLE", kSchiphol.latitude + 0.02, kSchiphol.longitude);
    f.listed("EHRD", kSchiphol.latitude + 0.2, kSchiphol.longitude);
    f.listEnd();
    CHECK(f.look(kSchiphol, 0.2) == State::Pending);
    CHECK(f.next(0.2) == Ask::Details && f.asked() == "HELI");
    f.details("Helipad", 0);
    f.detailsEnd();
    CHECK(f.next(0.3) == Ask::Details && f.asked() == "EHLE");
    f.details("Lelystad", 0);
    f.runway(1, runwayAt(2200));
    f.detailsEnd();
    CHECK(f.next(0.4) == Ask::Details && f.asked() == "EHAM");
    f.details("Schiphol", -3.7);
    f.runway(10, runwayAt(900));
    f.runway(11, runwayAt(4000));
    f.runway(12, runwayAt(100, 0));  // no length: not a runway
    // The thresholds name their runway, primary end first.
    f.threshold(11, 450);
    f.threshold(10, 0);
    f.threshold(10, 300);
    f.threshold(11, 5000);
    f.threshold(99, 100);
    f.detailsEnd();
    CHECK(f.next(0.5) == Ask::Nothing);  // the search is over: EHRD is too far
    CHECK(f.look(kSchiphol, 0.5) == State::Found);
    // Its runway is the nearest, though its reference point isn't.
    CHECK(f.airport().icao == "EHAM" && f.airport().name == "Schiphol");
    CHECK(f.airport().runways.size() == 2);
    CHECK_NEAR(f.airport().runways[0].primary.thresholdM, 0, 0);
    CHECK_NEAR(f.airport().runways[0].secondary.thresholdM, 300, 0);
    CHECK_NEAR(f.airport().runways[1].primary.thresholdM, 450, 0);
    CHECK_NEAR(f.airport().runways[1].secondary.thresholdM, 1500, 0);  // never past the middle

    // Good for a while and nearby; then it looks again.
    CHECK(f.look(kSchiphol, 15) == State::Found);
    const WorldPoint far{kSchiphol.latitude + 0.05, kSchiphol.longitude, 100};
    CHECK(f.look(far, 15) == State::Pending);
    CHECK(f.next(15) == Ask::List);
    f.listEnd();  // nothing around, as at the main menu
    CHECK(f.next(15.1) == Ask::Nothing);
    CHECK(f.look(far, 15.1) == State::None);
    CHECK(f.look(far, 17) == State::None);

    // Late answers from a search that is over change nothing.
    f.listed("EHAM", kSchiphol.latitude, kSchiphol.longitude);
    f.runway(10, runwayAt(0));
    f.detailsEnd();
    CHECK(f.next(15.2) == Ask::Nothing && f.look(far, 15.2) == State::None);

    // Nothing found is asked again after a moment.
    CHECK(f.look(far, 19) == State::Pending);

    // No list at all: a failure, asked again after a moment too.
    f.clear();
    CHECK(f.look(kSchiphol, 20) == State::Pending);
    CHECK(f.next(20) == Ask::List);
    CHECK(f.next(24) == Ask::Nothing && f.look(kSchiphol, 24) == State::Pending);
    CHECK(f.next(26) == Ask::Nothing && f.look(kSchiphol, 26) == State::Failed);
    CHECK(f.look(kSchiphol, 30) == State::Pending);

    // An airport that never answers is left out.
    CHECK(f.next(30) == Ask::List);
    f.listed("LOST", kSchiphol.latitude, kSchiphol.longitude);
    f.listed("EHAM", kSchiphol.latitude + 0.03, kSchiphol.longitude);
    f.listEnd();
    CHECK(f.next(30) == Ask::Details && f.asked() == "LOST");
    CHECK(f.next(31) == Ask::Nothing);
    CHECK(f.next(33) == Ask::Details && f.asked() == "EHAM");
    f.runway(10, runwayAt(900));
    f.detailsEnd();
    CHECK(f.next(33.1) == Ask::Nothing && f.look(kSchiphol, 33.1) == State::Found);
}

void testGroundProbe() {
    g_test = "ground probe";
    GroundProbe g;
    std::vector<GroundPoint> asked;
    CHECK(!g.next(0, asked));
    const std::vector<GroundPoint> points{{52.3, 4.7}, {52.4, 4.8}};
    CHECK(!g.measure(points, 0));
    CHECK(g.next(0, asked) && asked.size() == 2);
    CHECK_NEAR(asked[1].latitude, 52.4, 0);
    CHECK(!g.next(0.1, asked));  // handed out once
    const int round = g.round();
    g.height(round, 1, -3.7);
    g.height(round, 1, 99);  // the first answer counts
    g.height(round, 7, 1);
    CHECK(!g.measure(points, 0.2));
    g.height(round, 0, 2);
    CHECK(!g.next(0.2, asked) && g.measure(points, 0.2));
    CHECK_NEAR(g.heights()[0], 2, 0);
    CHECK_NEAR(g.heights()[1], -3.7, 0);

    // Other places: a new measurement, which a late answer to the last one doesn't touch.
    const std::vector<GroundPoint> others{{52.3, 4.7}, {52.4, 4.9}};
    CHECK(!g.measure(others, 0.3));
    CHECK(g.next(0.3, asked));
    g.height(round, 0, 50);
    g.height(g.round(), 0, 3);
    CHECK(!g.next(1, asked) && !g.measure(others, 1));
    // One place never answers: given up on, and unknown.
    CHECK(!g.next(2.5, asked) && g.measure(others, 2.5));
    CHECK_NEAR(g.heights()[0], 3, 0);
    CHECK(std::isnan(g.heights()[1]));
    // Asked again later, it is measured again.
    CHECK(!g.measure(others, 10) && g.next(10, asked));

    const int before = g.round();
    g.clear();
    CHECK(!g.next(11, asked) && !g.measure(others, 11));
    g.height(before, 0, 1);
    CHECK(std::isnan(g.heights()[0]));
}

void testControllerSpots() {
    g_test = "controller: airport and ground";
    Director d;
    Controller c(d);
    Context ctx;
    bool changed = false;
    const auto send = [&](const std::string& json) { return c.handle(json.c_str(), json.size(), ctx, changed); };
    const std::string ask = R"({"v":1,"id":1,"op":"airport"})";
    CHECK(send(ask).find("Load a flight first.") != std::string::npos);
    CHECK(send(R"({"v":1,"id":2,"op":"ground","points":[[1,2]]})").find("Load a flight first.") != std::string::npos);
    ctx.simConnected = true;
    ctx.aircraft.known = true;
    ctx.aircraft.position = WorldPoint{52.316651234, 4.796381234, 3.2};
    ctx.aircraft.heading = 266.8;

    CHECK(send(ask) == R"({"id":1,"ok":true,"pending":true})" && !changed);
    AirportFinder& f = c.airports();
    CHECK(f.next(0) == AirportFinder::Ask::List);
    f.listed("EHAM", 52.308, 4.764);
    f.listEnd();
    CHECK(f.next(0) == AirportFinder::Ask::Details);
    f.details("Schiphol", -3.708);
    Runway r = runwayAt(0);
    r.latitude = 52.316651234;
    f.runway(1, r);
    f.threshold(1, 98);
    f.detailsEnd();
    CHECK(f.next(0) == AirportFinder::Ask::Nothing);
    JsonValue reply = parse(send(ask));
    const JsonValue* a = reply.get("airport");
    CHECK(reply.get("ok")->asBool() && !reply.get("pending") && a && a->isObject());
    CHECK(a->get("icao")->asString() == "EHAM" && a->get("name")->asString() == "Schiphol");
    CHECK_NEAR(a->get("altitude")->asNumber(), -3.708, 1e-9);
    const JsonValue& runway = a->get("runways")->items()[0];
    // A place to a centimetre or so, not to the ten metres six digits give.
    CHECK_NEAR(runway.get("latitude")->asNumber(), 52.316651234, 1e-7);
    CHECK_NEAR(runway.get("lengthM")->asNumber(), 3000, 0);
    CHECK(runway.get("primary")->get("name")->asString() == "09");
    CHECK_NEAR(runway.get("primary")->get("thresholdM")->asNumber(), 98, 0);
    CHECK_NEAR(runway.get("secondary")->get("thresholdM")->asNumber(), 0, 0);

    // The status says where the aircraft is, as exactly.
    const JsonValue status = parse(c.statusJson(ctx));
    const JsonValue* position = status.get("aircraft")->get("position");
    CHECK_NEAR(position->get("latitude")->asNumber(), 52.316651234, 1e-7);
    CHECK_NEAR(position->get("longitude")->asNumber(), 4.796381234, 1e-7);
    CHECK_NEAR(position->get("altitude")->asNumber(), 3.2, 1e-9);
    CHECK_NEAR(status.get("aircraft")->get("headingDeg")->asNumber(), 266.8, 1e-9);

    // No airport around.
    ctx.wallSec = 60;
    CHECK(send(ask).find("pending") != std::string::npos);
    CHECK(f.next(60) == AirportFinder::Ask::List);
    f.listEnd();
    f.next(60);
    CHECK(send(ask) == R"({"id":1,"ok":true,"airport":null})");

    const std::string ground = R"({"v":1,"id":3,"op":"ground","points":[[52.3,4.7],[52.4,4.8]]})";
    CHECK(send(ground) == R"({"id":3,"ok":true,"pending":true})");
    std::vector<GroundPoint> asked;
    CHECK(c.ground().next(60, asked) && asked.size() == 2);
    c.ground().height(c.ground().round(), 0, -3.71);
    CHECK(!c.ground().next(63, asked));
    CHECK(send(ground) == R"({"id":3,"ok":true,"ground":[-3.71,null]})");
    for (const char* bad : {R"([])", R"([[91,0]])", R"([[1]])", R"([["a",2]])", R"(7)"}) {
        const std::string json = std::string(R"({"v":1,"id":4,"op":"ground","points":)") + bad + "}";
        CHECK(send(json).find(R"("ok":false)") != std::string::npos);
    }
}

void testMotion() {
    g_test = "motion";
    // Frames of uneven length; the simulator's step is the real time between two earlier frames.
    const double real[] = {0.033, 0.026, 0.040, 0.031, 0.036, 0.027, 0.039, 0.033, 0.029, 0.038};
    // An aircraft flying north-east at 40 m/s, climbing, and turning through north and the date line.
    const auto at = [](double sec) {
        Pose p;
        p.latitude = 10 + sec * 40 / 111195;
        p.longitude = wrap180(179.9996 + sec * 40 / 111195);
        p.altitude = 100 + 3 * sec;
        p.altitudeAboveGround = 90 + 3 * sec;
        p.heading = std::fmod(350 + 6 * sec, 360);
        p.pitch = 5 + 2 * sec;
        p.bank = -10 * sec;
        return p;
    };
    for (const double speed : {1.0, 2.0, 0.5}) {
        Motion m;
        std::vector<double> clock{7};
        for (int i = 0; i < 60; ++i) clock.push_back(clock.back() + real[i % 10]);
        const auto sim = [&](int i) { return speed * (clock[static_cast<size_t>(i)] - 7); };  // two frames late
        CHECK_NEAR(m.next().latitude, 0, 0);
        double worst = 0;
        double worstUsual = 0;
        for (int i = 2; i < 58; ++i) {
            const double now = sim(i - 2);
            m.add(now, clock[static_cast<size_t>(i)], at(now));
            if (i == 2) CHECK_NEAR(m.next().latitude, at(now).latitude, 0);  // nothing to go by yet
            if (i < 20) continue;
            const double then = sim(i - 1);
            CHECK_NEAR(m.nextStepSec(), then - now, 1e-9);
            const Pose p = m.next();
            const Pose e = at(then);
            worst = std::fmax(worst, distanceBetween(WorldPoint{p.latitude, p.longitude, p.altitude},
                                                     WorldPoint{e.latitude, e.longitude, e.altitude}));
            worstUsual = std::fmax(worstUsual, std::fabs(then - now - speed * 0.0332) * 40);
            CHECK_NEAR(wrap180(p.heading - e.heading), 0, 1e-6);
            CHECK(p.heading >= 0 && p.heading < 360);
            CHECK_NEAR(p.pitch, e.pitch, 1e-6);
            CHECK_NEAR(p.bank, e.bank, 1e-6);
            CHECK_NEAR(p.altitudeAboveGround, e.altitudeAboveGround, 1e-6);
        }
        CHECK(worst < 0.001);
        CHECK(worstUsual > 0.1);  // what the usual step would have missed by

        // A frame sent twice (found live) changes nothing.
        const double last = sim(55);
        const double ahead = m.next().latitude;
        CHECK(ahead > at(last).latitude);
        m.add(last, clock[57] + 0.001, at(last));
        CHECK_NEAR(m.next().latitude, ahead, 0);
        // Paused: the frames repeat, and the aircraft stays where it is.
        m.add(last, clock[57] + 0.2, at(last));
        CHECK_NEAR(m.next().latitude, at(last).latitude, 0);
        // Moved away: where it was says nothing.
        Pose far = at(last);
        far.latitude += 1;
        m.add(last + 0.03, clock[57] + 0.23, far);
        CHECK_NEAR(m.next().latitude, far.latitude, 0);
        CHECK_NEAR(m.nextStepSec(), 0, 0);
    }
    // A clock that jumps: the usual step, not a wild one.
    Motion m;
    for (int i = 0; i < 12; ++i) m.add(i * 0.03, i * 0.03 + (i == 10 ? 0.4 : 0), at(i * 0.03));
    CHECK_NEAR(m.nextStepSec(), 0.03, 1e-6);
}

// Cues ------------------------------------------------------------------------------------------

/** Feeds readings to a TriggerWatch, 20 a second, and counts what fires. */
struct Flight {
    TriggerWatch watch;
    double t = 0;
    FlightSignals s;
    int count[kTriggerCount] = {};
    int climbs = 0;
    int descents = 0;

    Flight() { s.hasSystems = true; }
    void run(double seconds) {
        const int frames = static_cast<int>(seconds * 20 + 0.5);
        for (int i = 0; i < frames; ++i) {
            watch.update(t, s);
            t += 0.05;
            for (int k = 0; k < kTriggerCount; ++k) count[k] += watch.fires(Trigger{static_cast<TriggerKind>(k), 0}) &&
                                                               !triggerHasHeight(static_cast<TriggerKind>(k));
            climbs += watch.fires(Trigger{TriggerKind::Climb, 1000});
            descents += watch.fires(Trigger{TriggerKind::Descend, 1000});
        }
    }
    int of(TriggerKind k) const { return count[static_cast<int>(k)]; }
    int total() const {
        int n = climbs + descents;
        for (int c : count) n += c;
        return n;
    }
};

void testTriggers() {
    g_test = "triggers: names";
    for (int i = 0; i < kTriggerCount; ++i) {
        TriggerKind kind = TriggerKind::Taxi;
        CHECK(triggerFromName(triggerName(static_cast<TriggerKind>(i)), kind) && static_cast<int>(kind) == i);
    }
    TriggerKind none = TriggerKind::Taxi;
    CHECK(!triggerFromName("nope", none));

    g_test = "triggers: an aircraft's own lever wins over the simulator's, once it is used";
    {
        Lever plain;
        CHECK(plain.read(0, true) && !plain.read(0, false));
        Lever own;
        CHECK(own.read(1, false));
        CHECK(!own.read(0, true));  // the A32NX's gear, still coming up
    }

    g_test = "triggers: a whole flight";
    Flight f;
    f.s.parkingBrake = true;
    f.run(2);
    CHECK(f.total() == 0);  // where things stand
    f.s.parkingBrake = false;
    f.s.groundSpeedKt = 15;
    f.run(5);
    CHECK(f.of(TriggerKind::Taxi) == 1 && f.total() == 1);
    // Crossing a runway is not leaving one.
    f.s.onRunway = true;
    f.run(5);
    f.s.onRunway = false;
    f.run(5);
    CHECK(f.of(TriggerKind::RunwayVacated) == 0);
    f.s.onRunway = true;
    f.s.groundSpeedKt = 39;
    f.run(1);
    CHECK(f.of(TriggerKind::TakeoffRoll) == 0);
    f.s.groundSpeedKt = 120;
    f.run(5);
    CHECK(f.of(TriggerKind::TakeoffRoll) == 1 && f.of(TriggerKind::Rotation) == 0);
    f.s.pitchDeg = 4;
    f.run(1);
    CHECK(f.of(TriggerKind::Rotation) == 1 && f.of(TriggerKind::Liftoff) == 0);
    f.s.onGround = false;
    f.s.onRunway = false;
    f.run(0.2);
    CHECK(f.of(TriggerKind::Liftoff) == 0);
    f.run(3);
    CHECK(f.of(TriggerKind::Liftoff) == 1 && f.of(TriggerKind::Rotation) == 1);
    f.s.gearDown = false;
    f.run(1);
    CHECK(f.of(TriggerKind::GearUp) == 1);
    f.s.heightFt = 999;
    f.run(1);
    CHECK(f.climbs == 0);
    f.s.heightFt = 1000;
    f.run(1);
    f.s.heightFt = 3000;
    f.run(1);
    CHECK(f.climbs == 1 && f.descents == 0);
    f.s.heightFt = 500;
    f.run(1);
    f.s.gearDown = true;
    f.run(1);
    CHECK(f.descents == 1 && f.climbs == 1 && f.of(TriggerKind::GearDown) == 1);
    // Touchdown, and a bounce that is neither a take-off nor another landing.
    f.s.onGround = true;
    f.s.onRunway = true;
    f.run(0.5);
    CHECK(f.of(TriggerKind::Touchdown) == 1);
    f.s.onGround = false;
    f.run(1);
    f.s.onGround = true;
    f.run(4);
    CHECK(f.of(TriggerKind::Touchdown) == 1 && f.of(TriggerKind::Liftoff) == 1);
    CHECK(f.of(TriggerKind::Rotation) == 1);
    // Braking down through the roll's speed, with some noise, is no take-off roll.
    f.s.groundSpeedKt = 39.9;
    f.run(1);
    f.s.groundSpeedKt = 40.1;
    f.run(1);
    CHECK(f.of(TriggerKind::TakeoffRoll) == 1);
    f.s.groundSpeedKt = 15;
    f.run(1);
    f.s.onRunway = false;
    f.run(1);
    CHECK(f.of(TriggerKind::RunwayVacated) == 0);
    f.run(2);
    CHECK(f.of(TriggerKind::RunwayVacated) == 1);
    // ...and another runway crossed on the way in.
    f.s.onRunway = true;
    f.run(3);
    f.s.onRunway = false;
    f.run(3);
    CHECK(f.of(TriggerKind::RunwayVacated) == 1);
    f.s.groundSpeedKt = 0;
    f.run(1);
    f.s.parkingBrake = true;
    f.run(2);
    CHECK(f.of(TriggerKind::ParkingBrake) == 1);

    g_test = "triggers: a tail wheel rotates from its lowest pitch";
    Flight tail;
    tail.s.pitchDeg = 12;
    tail.run(1);
    tail.s.groundSpeedKt = 45;
    tail.run(1);
    tail.s.pitchDeg = 1;
    tail.run(1);
    CHECK(tail.of(TriggerKind::Rotation) == 0);
    tail.s.pitchDeg = 5;
    tail.run(1);
    CHECK(tail.of(TriggerKind::Rotation) == 1);

    g_test = "triggers: lifting off without a rotation, armed in the air, and a slow landing";
    Flight slow;
    slow.s.groundSpeedKt = 30;
    slow.run(1);
    slow.s.onGround = false;
    slow.run(1);
    CHECK(slow.of(TriggerKind::Rotation) == 1 && slow.of(TriggerKind::Liftoff) == 1);
    Flight air;
    air.s.onGround = false;
    air.s.gearDown = false;
    air.s.heightFt = 2000;
    air.run(3);
    CHECK(air.total() == 0);
    air.s.onGround = true;
    air.s.onRunway = true;
    air.s.groundSpeedKt = 30;
    air.run(3);
    air.s.onRunway = false;
    air.run(3);
    CHECK(air.of(TriggerKind::Touchdown) == 1 && air.of(TriggerKind::RunwayVacated) == 1);

    g_test = "triggers: the gear and brake wait for their own first reading, and the clock may go back";
    Flight late;
    late.s.hasSystems = false;
    late.run(1);
    late.s.hasSystems = true;
    late.s.parkingBrake = true;
    late.run(1);
    CHECK(late.total() == 0);
    late.t = 0;
    late.s.groundSpeedKt = 100;
    late.run(1);
    CHECK(late.total() == 0);
}

constexpr const char* kAirTake =
    R"({"format":"shot-director/take","version":1,"id":"air","title":"Air","when":{"onGround":false},)"
    R"("fit":{"wingspanM":35.8,"lengthM":37.6,"scaleBy":"wingspan"},)"
    R"("shots":[{"kind":"orbit","durationSec":60,"radius":30,"height":4,"fromDeg":0,"toDeg":90}]})";

/** A module at work: the controller, its director and the simulator's clock. */
struct Armed {
    Director d;
    Controller c{d};
    Context ctx;
    FlightSignals s;
    std::vector<SimCommand> out;
    double t = 0;

    Armed() {
        s.hasSystems = true;
        ctx.simConnected = true;
        ctx.aircraft.known = true;
        ctx.aircraft.wingspanM = 35.8;
        ctx.aircraft.hasEyepoint = true;
        ctx.camera = CameraReading{2, 1, 3};
    }
    std::string send(const std::string& json) {
        bool changed = false;
        return c.handle(json.c_str(), json.size(), ctx, changed);
    }
    std::string arm(const std::string& cues) {
        return send(R"({"v":1,"id":1,"op":"arm","holdSec":4,"maxDistanceM":80,"cues":[)" + cues + "]}");
    }
    static std::string cue(const char* on, const char* take, const char* more = "") {
        return std::string(R"({"on":")") + on + "\"" + more + R"(,"take":)" + take + "}";
    }
    void run(double seconds) {
        const int frames = static_cast<int>(seconds * 20 + 0.5);
        for (int i = 0; i < frames; ++i) {
            t += 0.05;
            ctx.wallSec = t;
            ctx.aircraft.onGround = s.onGround;
            ctx.aircraft.groundSpeedKt = s.groundSpeedKt;
            c.onSignals(t, s, ctx);
            d.onFrame(t, t, kParked, ctx.camera, out);
            // The simulator shows our camera while a take plays, and the view given back after it.
            if (d.playing()) ctx.camera = kOurs;
            for (const SimCommand& command : out) {
                if (command.kind == SimCommand::Kind::WriteView) ctx.camera = command.view;
            }
            out.clear();
            d.onTick(t, out);
        }
    }
    std::string state(size_t i) {
        const JsonValue status = parse(c.statusJson(ctx));
        const std::vector<JsonValue>& cues = status.get("director")->get("cues")->items();
        return i < cues.size() ? cues[i].get("state")->asString() : "";
    }
    std::string takeId() const { return d.run() ? d.run()->take().id : ""; }
};

void testCues() {
    g_test = "cues: what arm refuses";
    {
        Armed a;
        CHECK(a.arm("").find("Give 1 to 16 cues.") != std::string::npos);
        CHECK(a.arm(Armed::cue("nope", kOrbitTake)).find("Cue 1: unknown trigger.") != std::string::npos);
        CHECK(a.arm(Armed::cue("climb", kOrbitTake)).find("Cue 1: the height") != std::string::npos);
        CHECK(a.arm(Armed::cue("climb", kOrbitTake, R"(,"heightFt":20000)")).find("the height") != std::string::npos);
        CHECK(a.arm(Armed::cue("taxi", kOrbitTake) + "," + Armed::cue("taxi", "{}")).find("Cue 2: Invalid take") !=
              std::string::npos);
        std::string many = Armed::cue("taxi", kOrbitTake);
        for (int i = 0; i < 16; ++i) many += "," + Armed::cue("taxi", kOrbitTake);
        CHECK(a.arm(many).find("Give 1 to 16 cues.") != std::string::npos);
        CHECK(!a.c.armed());
        a.ctx.aircraft.known = false;
        CHECK(a.arm(Armed::cue("taxi", kOrbitTake)).find("Load a flight first.") != std::string::npos);
        const JsonValue status = parse(a.c.statusJson(a.ctx));
        CHECK(!status.get("director")->get("armed")->asBool() && status.get("director")->get("last")->isNull());
    }

    g_test = "cues: one starts its take, gives the view back, and the last one disarms";
    {
        Armed a;
        CHECK(a.arm(Armed::cue("taxi", kOrbitTake) + "," + Armed::cue("climb", kOrbitTake, R"(,"heightFt":1000)")) ==
              R"({"id":1,"ok":true})");
        a.run(1);
        CHECK(a.c.armed() && !a.d.playing() && a.state(0) == "waiting");
        a.s.groundSpeedKt = 10;
        a.run(1);
        CHECK(a.takeId() == "orbit" && a.state(0) == "fired" && a.state(1) == "waiting");
        CHECK_NEAR(a.d.run()->options().maxDistanceM, 80, 1e-9);
        CHECK(a.c.lastCue()->seq == 1 && a.c.lastCue()->error.empty());
        a.run(3);
        CHECK(!a.d.playing() && sameView(a.ctx.camera, CameraReading{2, 1, 3}));
        a.s.heightFt = 1200;
        a.run(0.1);
        CHECK(a.d.playing() && !a.c.armed());
        const JsonValue status = parse(a.c.statusJson(a.ctx));
        CHECK(status.get("director")->get("ended")->asString() == "done");
        CHECK(status.get("director")->get("last")->get("on")->asString() == "climb");
        CHECK(status.get("director")->get("last")->get("heightFt")->asNumber() == 1000);
        a.run(3);
        CHECK(!a.d.playing());  // the last take plays out
    }

    g_test = "cues: a take for the air waits for lift-off, or is skipped";
    {
        Armed a;
        a.arm(Armed::cue("takeoffRoll", kAirTake) + "," + Armed::cue("parkingBrake", kOrbitTake));
        a.run(1);
        a.s.groundSpeedKt = 60;
        a.run(3);
        CHECK(a.state(0) == "due" && !a.d.playing());
        a.s.onGround = false;
        a.run(0.1);
        CHECK(a.takeId() == "air" && a.state(0) == "fired");
        Armed b;
        b.arm(Armed::cue("takeoffRoll", kAirTake) + "," + Armed::cue("parkingBrake", kOrbitTake));
        b.run(1);
        b.s.groundSpeedKt = 60;
        b.run(6);
        CHECK(b.state(0) == "skipped" && !b.d.playing() && b.c.armed());
        CHECK(b.c.lastCue()->error == "Only in flight.");
    }

    g_test = "cues: the next one cuts in; two at once play the first listed";
    {
        Armed a;
        a.arm(Armed::cue("liftoff", kAirTake) + "," + Armed::cue("gearUp", kViewTake) + "," +
              Armed::cue("liftoff", kOrbitTake) + "," + Armed::cue("touchdown", kOrbitTake));
        a.run(1);
        a.s.onGround = false;
        a.run(1);
        CHECK(a.takeId() == "air" && a.state(0) == "fired" && a.state(2) == "skipped");
        a.s.gearDown = false;
        a.run(0.1);
        CHECK(a.takeId() == "seats" && a.d.lastEnd()->reason == EndReason::Replaced);
        CHECK(a.d.run()->options().holdSec == 4);
    }

    g_test = "cues: the runway comes from the airport around";
    {
        Armed a;
        const Pose here{kSchiphol.latitude, kSchiphol.longitude, 0, 0, 0, 0, 0, 0};
        a.arm(Armed::cue("gearUp", kOrbitTake));
        a.run(0.1);
        CHECK(a.c.airports().next(a.t) == AirportFinder::Ask::Nothing);  // no cue needs it
        a.arm(Armed::cue("runwayVacated", kOrbitTake));
        a.ctx.aircraft.position = toWorld(here, Vec3{0, 0, 500});
        a.s.onGround = false;
        a.s.heightFt = 5000;
        a.run(3);
        CHECK(a.c.airports().next(a.t) == AirportFinder::Ask::Nothing);  // too high
        a.s.heightFt = 1000;
        a.s.groundSpeedKt = 130;
        a.run(0.1);
        CHECK(a.c.airports().next(a.t) == AirportFinder::Ask::List);
        a.c.airports().listed("EHAM", kSchiphol.latitude, kSchiphol.longitude);
        a.c.airports().listEnd();
        CHECK(a.c.airports().next(a.t) == AirportFinder::Ask::Details);
        a.c.airports().runway(1, runwayAt(500));
        a.c.airports().detailsEnd();
        a.c.airports().next(a.t);
        a.s.onGround = true;
        a.s.heightFt = 0;
        a.run(30);  // past the answer's age: it still holds while the next search runs
        a.s.groundSpeedKt = 12;
        a.run(1);
        CHECK(a.state(0) == "waiting");
        a.ctx.aircraft.position = toWorld(here, Vec3{0, 0, 560});
        a.run(1);
        CHECK(a.state(0) == "waiting");
        a.run(1.5);
        CHECK(a.takeId() == "orbit" && a.c.lastCue()->error.empty() && !a.c.armed());
    }

    g_test = "cues: Stop disarms, unless the take is the player's own";
    const std::string stop = R"({"v":1,"id":2,"op":"stop"})";
    {
        Armed a;
        a.arm(Armed::cue("taxi", kOrbitTake) + "," + Armed::cue("parkingBrake", kOrbitTake));
        a.run(1);
        a.send(playCommand(kAirTake, 3));  // refused on the ground
        a.send(playCommand(kOrbitTake, 3));
        a.run(0.5);
        CHECK(a.send(stop).find("true") != std::string::npos && a.c.armed());
        a.run(1);
        a.s.groundSpeedKt = 10;
        a.run(0.5);
        CHECK(a.d.playing());
        CHECK(a.send(stop).find("true") != std::string::npos && !a.c.armed());
        a.run(0.5);
        CHECK(!a.d.playing());
        CHECK(a.send(stop).find("Nothing is playing.") != std::string::npos);
        a.s.parkingBrake = true;
        a.run(1);
        CHECK(!a.d.playing());
        // With nothing playing, Stop still disarms.
        a.arm(Armed::cue("gearUp", kOrbitTake));
        CHECK(a.send(stop).find("true") != std::string::npos && !a.c.armed());
        a.arm(Armed::cue("gearUp", kOrbitTake));
        CHECK(a.send(R"({"v":1,"id":4,"op":"disarm"})") == R"({"id":4,"ok":true})" && !a.c.armed());
        a.arm(Armed::cue("gearUp", kOrbitTake));
        a.c.flightEnded();
        CHECK(!a.c.armed());
        CHECK(parse(a.c.statusJson(a.ctx)).get("director")->get("ended")->asString() == "flightEnded");
    }

    g_test = "director: a take started while a view is on its way back keeps that view";
    {
        Director d;
        std::vector<SimCommand> out;
        d.play(takeOf(kOrbitTake), RunOptions{}, CameraReading{3, 4, 2}, 0);
        d.onFrame(0, 0, kParked, kOurs, out);
        d.onFrame(2.1, 2.1, kParked, kOurs, out);
        CHECK(!d.playing());
        d.play(takeOf(kOrbitTake), RunOptions{}, kOurs, 2.15);
        d.onFrame(2.2, 2.2, kParked, kOurs, out);
        out.clear();
        d.onFrame(4.5, 4.5, kParked, kOurs, out);
        CHECK(!d.playing() && !out.empty() && sameView(out.back().view, CameraReading{3, 4, 2}));
    }
}

int main() {
    testGolden();
    testJson();
    testFormatVersions();
    testAircraftBinding();
    testAircraftShape();
    testAircraftGear();
    testDirectorFinishes();
    testDirectorStops();
    testDirectorViewPicked();
    testDirectorNotShown();
    testDirectorOutOfRing();
    testDirectorTooClose();
    testFixedAttitude();
    testLevelCamera();
    testWorldCamera();
    testDirectorViews();
    testDirectorModeChange();
    testDirectorReplace();
    testController();
    testFiles();
    testFitProfiles();
    testControllerFit();
    testAirportFinder();
    testGroundProbe();
    testControllerSpots();
    testMotion();
    testTriggers();
    testCues();
    std::printf("%d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
