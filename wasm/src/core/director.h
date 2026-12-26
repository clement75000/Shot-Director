// Plays takes: the state machine between commands (play / stop), simulator frames and the
// camera writes they cause. No SimConnect here: the module feeds it readings and carries out the
// SimCommands it returns, so all of this is tested natively (wasm/tests).
//
// Behaviour carried over from Remote-Cockpit ADR-0024, found live in MSFS 2020:
// - a take ends when its time is up, or on STOP: the view from before the take comes back (also
//   when the aircraft leaves a fixed camera's range without passing it: OutOfRing);
// - when the player picks a view (the camera stops showing ours), the take ends WITHOUT giving the
//   view back: the player chose that view;
// - when the 6DOF camera does not show within 1.5 s (a menu, the replay), the take is dropped;
// - after a camera mode change the view is written again 300 ms and 900 ms later (the mode
//   change completes after the view written with it); and at once, on the frames within 1.5 s
//   where the new mode reads with another view (it reads ours for a frame, then falls back to
//   its default or last view: fixed 0, seat 4), at most 3 times, so that view only flashes;
// - STOP takes effect on the next frame, or after 0.5 s if no frame comes.
#pragma once

#include <string>
#include <vector>

#include "evaluator.h"

namespace sd {

/** What the simulator's camera shows (CAMERA STATE, CAMERA VIEW TYPE AND INDEX:0/1). */
struct CameraReading {
    int state = 0;
    int viewType = 0;
    int viewIndex = 0;
};

/** `CAMERA STATE` values that are the simulator's own cameras (anything else reads as ours). */
bool isOwnCameraState(int state);
/** `CAMERA STATE` for a view type: cockpit 2 for seats/instruments/quickviews, external 3, fixed 5. */
int stateForViewType(ViewType type);

struct SimCommand {
    enum class Kind { Place6dof, WriteView };
    Kind kind = Kind::Place6dof;
    // Place6dof: relative to the pilot's eyepoint (SimConnect_CameraSetRelative6DOF)
    // Its bank is positive with the LEFT side down (spike S13), unlike Frame::bank.
    double x = 0, y = 0, z = 0, pitch = 0, bank = 0, heading = 0;
    // WriteView
    CameraReading view;
};

// OutOfRing: the aircraft left a fixed camera's range (the LOD ring, or more when the take puts the
// camera farther out) without passing it, before the take's time was up.
// TooClose: the aircraft reached a fixed or world camera, which would have gone inside it.
// OutOfRange: a world camera started with the aircraft out of its range.
enum class EndReason { Finished, Stopped, ViewPicked, NotShown, Replaced, Error, OutOfRing, TooClose, OutOfRange };
const char* endReasonName(EndReason reason);

struct EndRecord {
    int seq = 0;
    std::string takeId;
    EndReason reason = EndReason::Finished;
};

class Director {
public:
    /** The pilot's eyepoint in the aircraft frame (6DOF positions are relative to it). */
    void setEyepoint(const Vec3& eyepoint) { eyepoint_ = eyepoint; }

    /** Starts a take now (replacing one that plays). `camera` is what shows now, to give back. */
    void play(const Take& take, const RunOptions& options, const CameraReading& camera, double wallSec);
    /** Asks the playing take to stop; false when nothing plays. */
    bool stop(double wallSec);

    /** One simulator frame: the aircraft, the camera and the simulator clock. */
    void onFrame(double simTimeSec, double wallSec, const Pose& pose, const CameraReading& camera,
                 std::vector<SimCommand>& out);
    /** Wall-clock tick (every visual frame, even paused): due rewrites and stop timeouts. */
    void onTick(double wallSec, std::vector<SimCommand>& out);

    bool playing() const { return run_ != nullptr; }
    /** Watching the frames after a mode change (also after a take, for the view given back). */
    bool settling() const { return settle_.active; }
    const Run* run() const { return run_; }
    double elapsedSec() const { return elapsed_; }
    const EndRecord* lastEnd() const { return hasEnd_ ? &last_ : nullptr; }

    Director() = default;
    ~Director();
    Director(const Director&) = delete;
    Director& operator=(const Director&) = delete;

private:
    void end(EndReason reason, bool restore, double wallSec, std::vector<SimCommand>* out);
    void writeView(const CameraReading& view, double wallSec, std::vector<SimCommand>& out);

    struct PendingWrite {
        double dueWallSec;
        CameraReading view;
    };

    // Until EYEPOINT POSITION is read. Remote Cockpit's guess for the A32NX: the simulator says
    // (-0.53, 1.33, 13.33) there.
    Vec3 eyepoint_{0, 2.5, 15};
    Run* run_ = nullptr;
    CameraReading restore_;
    bool hasStart_ = false;
    double simStart_ = 0;
    double playWall_ = 0;
    double elapsed_ = 0;
    // 6DOF shots: has our camera shown since the shot kind last changed?
    bool shown_ = false;
    double shownSinceWall_ = 0;
    // View shots: the view we wrote, and when its grace ends.
    int viewShot_ = -1;
    CameraReading expected_;
    double viewGraceEndWall_ = 0;
    bool viewAdopted_ = false;
    // STOP requested, carried out on the next frame (or after 0.5 s).
    bool stopRequested_ = false;
    double stopWall_ = 0;
    std::vector<PendingWrite> pending_;
    // After a view write that changes the camera mode: the view, until when it is watched, and
    // how many more times it may be written again (see onFrame).
    struct Settle {
        bool active = false;
        CameraReading view;
        double untilWall = 0;
        int rewrites = 0;
        bool echoed = false;  // the first frame of the new mode got its write
        // The first other view the new mode read: the simulator's fallback, written over.
        bool hasFallback = false;
        CameraReading fallback;
    };
    Settle settle_;
    CameraReading lastCamera_;
    bool hasEnd_ = false;
    EndRecord last_;
    int seq_ = 0;
};

}  // namespace sd
