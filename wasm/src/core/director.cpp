#include "director.h"

#include <cmath>

namespace sd {

namespace {

constexpr double kShowGraceSec = 1.5;
constexpr double kViewGraceSec = 1.5;
constexpr double kStopTimeoutSec = 0.5;
constexpr double kRewriteSec[] = {0.3, 0.9};
// After a mode change, how many times the view is written again at once when the new mode reads
// with another view: a cap, so a view the simulator settles on (fixed 18 for a fixed 19 the
// aircraft lacks) is not fought.
constexpr int kModeRewrites = 3;

bool sameView(const CameraReading& a, const CameraReading& b) {
    return a.state == b.state && a.viewType == b.viewType && a.viewIndex == b.viewIndex;
}

/** The view to give back when the one before the take is not one of the simulator's own. */
constexpr CameraReading kCockpitPilot{2, 1, 0};

}  // namespace

bool isOwnCameraState(int state) {
    switch (state) {
        case 2:  // cockpit
        case 3:  // external
        case 4:  // drone
        case 5:  // fixed
        case 6:  // environment
        case 9:  // showcase
            return true;
        default:
            return false;
    }
}

int stateForViewType(ViewType type) {
    switch (type) {
        case ViewType::Pilot:
        case ViewType::Instrument:
        case ViewType::Quickview:
            return 2;
        case ViewType::ExternalQuickview:
            return 3;
        case ViewType::Fixed:
            return 5;
    }
    return 2;
}

const char* endReasonName(EndReason reason) {
    switch (reason) {
        case EndReason::Finished: return "finished";
        case EndReason::Stopped: return "stopped";
        case EndReason::ViewPicked: return "viewPicked";
        case EndReason::NotShown: return "notShown";
        case EndReason::Replaced: return "replaced";
        case EndReason::Error: return "error";
        case EndReason::OutOfRing: return "outOfRing";
        case EndReason::TooClose: return "tooClose";
        case EndReason::OutOfRange: return "outOfRange";
    }
    return "error";
}

Director::~Director() { delete run_; }

void Director::play(const Take& take, const RunOptions& options, const CameraReading& camera, double wallSec) {
    if (run_) {
        // A take started while another plays gives back the view from before the first.
        const CameraReading keep = restore_;
        end(EndReason::Replaced, false, wallSec, nullptr);
        restore_ = keep;
    } else {
        // Right after a take, its view is still on its way back (a cue can start then): keep that one.
        if (pending_.empty()) restore_ = isOwnCameraState(camera.state) ? camera : kCockpitPilot;
        pending_.clear();
    }
    run_ = new Run(take, options);
    lastCamera_ = camera;
    hasStart_ = false;
    playWall_ = wallSec;
    elapsed_ = 0;
    shown_ = false;
    shownSinceWall_ = wallSec;
    viewShot_ = -1;
    viewAdopted_ = false;
    stopRequested_ = false;
}

bool Director::stop(double wallSec) {
    if (!run_) return false;
    if (!stopRequested_) {
        stopRequested_ = true;
        stopWall_ = wallSec;
    }
    return true;
}

void Director::writeView(const CameraReading& view, double wallSec, std::vector<SimCommand>& out) {
    SimCommand c;
    c.kind = SimCommand::Kind::WriteView;
    c.view = view;
    out.push_back(c);
    for (double delay : kRewriteSec) pending_.push_back(PendingWrite{wallSec + delay, view});
    // A mode change: watch the next frames (see onFrame).
    settle_.active = lastCamera_.state != view.state;
    settle_.view = view;
    settle_.untilWall = wallSec + kViewGraceSec;
    settle_.rewrites = kModeRewrites;
    settle_.echoed = false;
    settle_.hasFallback = false;
}

void Director::end(EndReason reason, bool restore, double wallSec, std::vector<SimCommand>* out) {
    if (!run_) return;
    last_.seq = ++seq_;
    last_.takeId = run_->take().id;
    last_.reason = reason;
    hasEnd_ = true;
    delete run_;
    run_ = nullptr;
    stopRequested_ = false;
    pending_.clear();
    settle_.active = false;  // a view the player picked is not fought
    if (restore && out) writeView(restore_, wallSec, *out);
}

void Director::onTick(double wallSec, std::vector<SimCommand>& out) {
    if (run_ && stopRequested_ && wallSec - stopWall_ >= kStopTimeoutSec) {
        end(EndReason::Stopped, true, wallSec, &out);
    }
    for (size_t i = 0; i < pending_.size();) {
        if (pending_[i].dueWallSec <= wallSec) {
            SimCommand c;
            c.kind = SimCommand::Kind::WriteView;
            c.view = pending_[i].view;
            out.push_back(c);
            pending_.erase(pending_.begin() + static_cast<long>(i));
        } else {
            ++i;
        }
    }
}

void Director::onFrame(double simTimeSec, double wallSec, const Pose& pose, const CameraReading& camera,
                       std::vector<SimCommand>& out) {
    lastCamera_ = camera;
    bool picked = false;
    if (settle_.active) {
        // Found live (MSFS 2020, A32NX): after a mode change the simulator reads our view for one
        // frame, then falls back to that mode's default or last view (fixed 0 above the tail for
        // window 13, seat 4 for seat 1), which showed until the 300 ms rewrite. Written again on
        // the frame that first reads the new mode (to land with the fallback), then on any frame
        // that reads the fallback again, so it shows for a frame at most. The fallback is the
        // first other view the mode reads: a second one is the player's pick, and is not fought.
        if (wallSec > settle_.untilWall || settle_.rewrites <= 0) {
            settle_.active = false;
        } else if (camera.state == settle_.view.state) {
            bool write = false;
            if (!settle_.echoed) {
                settle_.echoed = true;
                write = true;
            } else if (!sameView(camera, settle_.view)) {
                if (!settle_.hasFallback || sameView(camera, settle_.fallback)) {
                    --settle_.rewrites;
                    write = true;
                } else {
                    picked = true;
                }
            }
            if (!sameView(camera, settle_.view) && !settle_.hasFallback) {
                settle_.hasFallback = true;
                settle_.fallback = camera;
            }
            if (picked) {
                settle_.active = false;
                pending_.clear();  // the timed rewrites would fight the pick too
            } else if (write) {
                SimCommand c;
                c.kind = SimCommand::Kind::WriteView;
                c.view = settle_.view;
                out.push_back(c);
            }
        }
    }
    if (picked && run_) {
        end(EndReason::ViewPicked, false, wallSec, &out);
        return;
    }
    if (!run_) return;
    if (stopRequested_) {
        end(EndReason::Stopped, true, wallSec, &out);
        return;
    }
    if (!hasStart_) {
        hasStart_ = true;
        simStart_ = simTimeSec;
    }
    elapsed_ = simTimeSec - simStart_;
    const Frame f = run_->frame(elapsed_, pose);
    if (f.kind == Frame::Kind::TooClose) {
        end(EndReason::TooClose, true, wallSec, &out);
        return;
    }
    if (f.kind == Frame::Kind::OutOfRange) {
        end(EndReason::OutOfRange, true, wallSec, &out);
        return;
    }
    if (f.kind == Frame::Kind::Passed) {
        end(EndReason::Finished, true, wallSec, &out);
        return;
    }
    if (f.kind == Frame::Kind::None) {
        // Before its time is up, only a fixed camera out of its range gives no frame.
        end(elapsed_ < run_->durationSec() ? EndReason::OutOfRing : EndReason::Finished, true, wallSec, &out);
        return;
    }
    if (f.kind == Frame::Kind::View) {
        const CameraReading view{stateForViewType(f.viewType), static_cast<int>(f.viewType), f.viewIndex};
        if (f.shot != viewShot_) {
            viewShot_ = f.shot;
            expected_ = view;
            viewGraceEndWall_ = wallSec + kViewGraceSec;
            viewAdopted_ = false;
            shown_ = false;
            pending_.clear();  // the last shot's rewrites would bring its view back
            writeView(view, wallSec, out);
            return;
        }
        if (wallSec < viewGraceEndWall_) return;
        if (!viewAdopted_) {
            // The simulator sometimes settles on a nearby view (seat 3 for seat 4): it counts as ours.
            viewAdopted_ = true;
            pending_.clear();
            if (isOwnCameraState(camera.state)) expected_ = camera;
            return;
        }
        if (!sameView(camera, expected_)) end(EndReason::ViewPicked, false, wallSec, &out);
        return;
    }
    // A 6DOF shot.
    if (viewShot_ != -1) {
        // Coming from a view shot: our camera has to show again.
        viewShot_ = -1;
        shown_ = false;
        shownSinceWall_ = wallSec;
        pending_.clear();
        settle_.active = false;
    }
    if (!isOwnCameraState(camera.state)) {
        shown_ = true;
    } else if (shown_) {
        end(EndReason::ViewPicked, false, wallSec, &out);
        return;
    } else if (wallSec - shownSinceWall_ > kShowGraceSec) {
        end(EndReason::NotShown, false, wallSec, &out);
        return;
    }
    SimCommand c;
    c.kind = SimCommand::Kind::Place6dof;
    c.x = f.position.x - eyepoint_.x;
    c.y = f.position.y - eyepoint_.y;
    c.z = f.position.z - eyepoint_.z;
    c.pitch = std::fmax(-89.0, std::fmin(89.0, f.pitch));
    c.bank = -f.bank;  // the simulator's is positive to the left (spike S13)
    c.heading = std::fmax(-179.99, std::fmin(179.99, f.heading));
    out.push_back(c);
}

}  // namespace sd
