import { formatSeconds } from '../model/library.ts';
import type { Status } from '../protocol.ts';

interface Props {
  readonly playing: NonNullable<Status['playing']>;
  /** The module or the simulator stopped answering: what shows may be stale. */
  readonly lost: boolean;
  readonly onStop: () => void;
}

/** The take playing now, at the bottom of the page: its progress and the big STOP. */
export function NowPlaying({ playing, lost, onStop }: Props) {
  const { title, elapsedSec, durationSec } = playing;
  const percent = durationSec > 0 ? Math.min(100, (elapsedSec / durationSec) * 100) : 0;
  const remaining = formatSeconds(durationSec - elapsedSec);
  return (
    <section class={`sd-now${lost ? ' sd-now--lost' : ''}`} aria-label="Now playing">
      <div class="sd-now-text">
        <div class="sd-now-line">
          <span class="sd-kicker">{lost ? 'Status lost' : 'Playing'}</span>
          <strong class="sd-now-title">{title}</strong>
        </div>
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
        {lost ? (
          <span class="sd-take-reason" role="alert">
            No news from the simulator: Stop may not reach it.
          </span>
        ) : (
          // MSFS 2020 ignores view keys while a take plays (spike S7): Stop is the way back.
          <span class="sd-muted">{remaining} left · Stop gives your view back</span>
        )}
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
