import { snap, type Slider as SliderSpec } from '@shot-director/take-format';
import { useRef } from 'preact/hooks';
import { ActionIcon } from './Icons.tsx';

interface Props {
  readonly spec: SliderSpec;
  readonly value: number;
  readonly onChange: (value: number) => void;
}

/** A slider value with its unit: "40 m", "180°", "14 s", or a count: "6". */
export function formatValue(spec: SliderSpec, value: number): string {
  return spec.unit === '°' || spec.unit === ''
    ? `${String(value)}${spec.unit}`
    : `${String(value)} ${spec.unit}`;
}

/** Big steps (Page Up/Down) move this many steps. */
const PAGE_STEPS = 10;

/**
 * One slider of a Shape template: a track to drag or click, the arrow keys, and big − and +
 * buttons. Drawn by hand: the sim's browser has no dependable `<input type="range">`.
 */
export function Slider({ spec, value, onChange }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const labelId = `sd-slider-${spec.id}`;
  const percent = ((value - spec.min) / (spec.max - spec.min)) * 100;
  const set = (next: number): void => {
    const snapped = snap(spec, next);
    if (snapped !== value) onChange(snapped);
  };

  const fromPointer = (clientX: number): void => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    set(spec.min + ratio * (spec.max - spec.min));
  };

  const onMouseDown = (event: MouseEvent): void => {
    event.preventDefault();
    track.current?.focus();
    fromPointer(event.clientX);
    const move = (e: MouseEvent): void => {
      fromPointer(e.clientX);
    };
    const up = (): void => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const keys: Readonly<Record<string, number>> = {
      ArrowLeft: value - spec.step,
      ArrowDown: value - spec.step,
      ArrowRight: value + spec.step,
      ArrowUp: value + spec.step,
      PageDown: value - spec.step * PAGE_STEPS,
      PageUp: value + spec.step * PAGE_STEPS,
      Home: spec.min,
      End: spec.max,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    set(next);
  };

  return (
    <div class="sd-slider-row">
      <div class="sd-slider-text">
        <span class="sd-label" id={labelId}>
          {spec.label}
        </span>
        <span class="sd-slider-value">{formatValue(spec, value)}</span>
      </div>
      <button
        type="button"
        class="sd-btn sd-btn--step"
        aria-label={`Less ${spec.label.toLowerCase()}`}
        disabled={value <= spec.min}
        onClick={() => {
          set(value - spec.step);
        }}
      >
        <ActionIcon kind="minus" />
      </button>
      <div
        ref={track}
        class="sd-slider"
        role="slider"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-valuemin={spec.min}
        aria-valuemax={spec.max}
        aria-valuenow={value}
        aria-valuetext={formatValue(spec, value)}
        onMouseDown={onMouseDown}
        onKeyDown={onKeyDown}
      >
        <div class="sd-slider-track">
          <div class="sd-slider-fill" style={{ width: `${String(percent)}%` }} />
        </div>
        <div class="sd-slider-thumb" style={{ left: `${String(percent)}%` }} />
      </div>
      <button
        type="button"
        class="sd-btn sd-btn--step"
        aria-label={`More ${spec.label.toLowerCase()}`}
        disabled={value >= spec.max}
        onClick={() => {
          set(value + spec.step);
        }}
      >
        <ActionIcon kind="add" />
      </button>
    </div>
  );
}
