import type { ComponentChildren } from 'preact';

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  /** Shown before the label: a decorative icon. */
  readonly icon?: ComponentChildren;
  /** Shown after the label, e.g. a count. */
  readonly extra?: ComponentChildren;
}

interface Props<T extends string> {
  /** The group's accessible name. */
  readonly label: string;
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}

/** Two or three choices side by side, one picked: buttons with `aria-pressed`. */
export function Segmented<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <div class="sd-segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          class={`sd-seg${o.icon ? ' sd-seg--icon' : ''}${o.value === value ? ' sd-seg--on' : ''}`}
          aria-pressed={o.value === value}
          onClick={() => {
            onChange(o.value);
          }}
        >
          {o.icon}
          {o.label}
          {o.extra}
        </button>
      ))}
    </div>
  );
}
