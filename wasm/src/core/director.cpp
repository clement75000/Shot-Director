#include "director.h"

#include <cmath>

namespace sd {

namespace {

constexpr double kShowGraceSec = 1.5;
constexpr double kViewGraceSec = 1.5;
constexpr double kStopTimeoutSec = 0.5;
constexpr double kRewriteSec[] = {0.3, 0.9};
// After a mode change, the frames on which the view is written again as soon as the new mode
// reads with the wrong view (its default, e.g. fixed 0): a cap, so a nearby seat the simulator
// settles on is not fought.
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
        restore_ = isOwnCameraState(camera.state) ? camera : kCockpitPilot;
        pending_.clear();
    }
    run_ = new Run(take, options);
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
    if (f.kind == Frame::Kind::None) {
        end(EndReason::Finished, true, wallSec, &out);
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
            modeRewrites_ = camera.state != view.state ? kModeRewrites : 0;
            pending_.clear();  // the last shot's rewrites would bring its view back
            writeView(view, wallSec, out);
            return;
        }
        if (wallSec < viewGraceEndWall_) {
            // A mode change completes after the view written with it: the new mode first shows
            // its default view (fixed 0, above the aircraft, before window 13). Write ours again
            // the moment the new mode reads, not 300 ms later.
            if (modeRewrites_ > 0 && camera.state == expected_.state) {
                if (sameView(camera, expected_)) {
                    modeRewrites_ = 0;
                } else {
                    --modeRewrites_;
                    SimCommand c;
                    c.kind = SimCommand::Kind::WriteView;
                    c.view = expected_;
                    out.push_back(c);
                }
            }
            return;
        }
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
    c.bank = 0;
    c.heading = std::fmax(-179.99, std::fmin(179.99, f.heading));
    out.push_back(c);
}

}  // namespace sd
