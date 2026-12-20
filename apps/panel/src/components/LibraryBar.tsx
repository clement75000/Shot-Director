import { LIMITS } from '@shot-director/take-format';
import { Segmented } from './Segmented.tsx';
import { ActionIcon, CutMark, FilterIcon } from './Icons.tsx';

interface Props {
  readonly onlyPlayable: boolean;
  readonly counts: { readonly playable: number; readonly all: number };
  readonly holdSec: number;
  /** Some take listed holds its shots: the hold time matters. */
  readonly showHold: boolean;
  readonly onOnlyPlayable: (only: boolean) => void;
  readonly onHold: (sec: number) => void;
}

type Filter = 'fits' | 'all';

/** "Fits now / All", and the hold time when a listed take cuts between held shots. */
export function LibraryBar({
  onlyPlayable,
  counts,
  holdSec,
  showHold,
  onOnlyPlayable,
  onHold,
}: Props) {
  return (
    <div class="sd-bar">
      <Segmented<Filter>
        label="Which takes to show"
        value={onlyPlayable ? 'fits' : 'all'}
        options={[
          {
            value: 'fits',
            label: 'Fits now',
            icon: <FilterIcon kind="fits" />,
            extra: <span class="sd-count">{counts.playable}</span>,
          },
          {
            value: 'all',
            label: 'All',
            icon: <FilterIcon kind="all" />,
            extra: <span class="sd-count">{counts.all}</span>,
          },
        ]}
        onChange={(f) => {
          onOnlyPlayable(f === 'fits');
        }}
      />
      {showHold && (
        <div class="sd-hold" role="group" aria-label="Hold time for cuts">
          <CutMark />
          <span class="sd-label">Cut</span>
          <button
            type="button"
            class="sd-btn sd-btn--step"
            aria-label="Shorter cuts"
            disabled={holdSec <= LIMITS.holdMinSec}
            onClick={() => {
              onHold(Math.max(LIMITS.holdMinSec, holdSec - 1));
            }}
          >
            <ActionIcon kind="minus" />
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
            <ActionIcon kind="add" />
          </button>
        </div>
      )}
    </div>
  );
}
