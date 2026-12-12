import { LIMITS } from '@shot-director/take-format';

interface Props {
  readonly onlyPlayable: boolean;
  readonly counts: { readonly playable: number; readonly all: number };
  readonly holdSec: number;
  readonly onOnlyPlayable: (only: boolean) => void;
  readonly onHold: (sec: number) => void;
}

/** "Fits now / All" and the hold time for takes of held shots. */
export function LibraryBar({ onlyPlayable, counts, holdSec, onOnlyPlayable, onHold }: Props) {
  return (
    <div class="sd-bar">
      <div class="sd-segmented" role="group" aria-label="Which takes to show">
        <button
          type="button"
          class={`sd-seg${onlyPlayable ? ' sd-seg--on' : ''}`}
          aria-pressed={onlyPlayable}
          onClick={() => {
            onOnlyPlayable(true);
          }}
        >
          Fits now <span class="sd-count">{counts.playable}</span>
        </button>
        <button
          type="button"
          class={`sd-seg${onlyPlayable ? '' : ' sd-seg--on'}`}
          aria-pressed={!onlyPlayable}
          onClick={() => {
            onOnlyPlayable(false);
          }}
        >
          All <span class="sd-count">{counts.all}</span>
        </button>
      </div>
      <div class="sd-hold" role="group" aria-label="Hold time for cuts">
        <span class="sd-label">Cuts</span>
        <button
          type="button"
          class="sd-btn sd-btn--step"
          aria-label="Shorter cuts"
          disabled={holdSec <= LIMITS.holdMinSec}
          onClick={() => {
            onHold(Math.max(LIMITS.holdMinSec, holdSec - 1));
          }}
        >
          −
        </button>
        <span class="sd-hold-value" aria-live="polite">
          {holdSec} s
        </span>
        <button
          type="button"
          class="sd-btn sd-btn--step"
          aria-label="Longer cuts"
          disabled={holdSec >= LIMITS.holdMaxSec}
          onClick={() => {
            onHold(Math.min(LIMITS.holdMaxSec, holdSec + 1));
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}
