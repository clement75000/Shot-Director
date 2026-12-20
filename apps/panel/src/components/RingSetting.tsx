import { RING_MAX_M, RING_MIN_M, RING_STEP_M } from '../model/rings.ts';
import { ActionIcon } from './Icons.tsx';

interface Props {
  readonly ringM: number;
  /** What the ring is set for, e.g. "A20N"; `null` while no aircraft is known. */
  readonly aircraft: string | null;
  readonly onChange: (m: number) => void;
  /** Said under "LOD ring" instead of the aircraft (Settings names it in its header). */
  readonly hint?: string;
}

/**
 * This aircraft's LOD ring: past it the simulator draws a simpler model, so the preview warns and
 * a fixed camera lets the aircraft go. Kept per aircraft type.
 */
export function RingSetting({ ringM, aircraft, onChange, hint }: Props) {
  return (
    <div class="sd-ring" role="group" aria-label="LOD ring for this aircraft">
      <div class="sd-ring-text">
        <span class="sd-label">LOD ring</span>
        <span class="sd-muted sd-ring-for">
          {aircraft === null ? 'Waiting for the aircraft' : (hint ?? `For the ${aircraft}`)}
        </span>
      </div>
      <button
        type="button"
        class="sd-btn sd-btn--step"
        aria-label="Smaller ring"
        disabled={aircraft === null || ringM <= RING_MIN_M}
        onClick={() => {
          onChange(ringM - RING_STEP_M);
        }}
      >
        <ActionIcon kind="minus" />
      </button>
      <span class="sd-hold-value" aria-live="polite">
        {ringM} m
      </span>
      <button
        type="button"
        class="sd-btn sd-btn--step"
        aria-label="Larger ring"
        disabled={aircraft === null || ringM >= RING_MAX_M}
        onClick={() => {
          onChange(ringM + RING_STEP_M);
        }}
      >
        <ActionIcon kind="add" />
      </button>
    </div>
  );
}
