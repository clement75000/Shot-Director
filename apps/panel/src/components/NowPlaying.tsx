import { formatSeconds } from '../model/library.ts';
import type { Status } from '../protocol.ts';

interface Props {
  readonly playing: NonNullable<Status['playing']>;
  readonly onStop: () => void;
}

/** The take playing now: its progress and the big STOP. */
export function NowPlaying({ playing, onStop }: Props) {
  const { title, elapsedSec, durationSec } = playing;
  const percent = durationSec > 0 ? Math.min(100, (elapsedSec / durationSec) * 100) : 0;
  const remaining = formatSeconds(durationSec - elapsedSec);
  return (
    <section class="sd-now" aria-label="Now playing">
      <div class="sd-now-text">
        <span class="sd-kicker">Playing</span>
        <strong class="sd-now-title">{title}</strong>
        <div
          class="sd-progress"
          role="progressbar"
          aria-label={`${title}: ${remaining} left`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
        >
          <div class="sd-progress-fill" style={{ width: `${String(percent)}%` }} />
        </div>
        {/* MSFS 2020 ignores view keys while a take plays (spike S7): Stop is the way back. */}
        <span class="sd-muted">{remaining} left · Stop gives your view back</span>
      </div>
      <button
        type="button"
        class="sd-btn sd-btn--stop"
        onClick={onStop}
        aria-label={`Stop ${title}`}
      >
        <span class="sd-icon-stop" aria-hidden="true" />
        Stop
      </button>
    </section>
  );
}
