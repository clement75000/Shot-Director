import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { SectionIcon, type SectionIconKind } from './Icons.tsx';

interface Props {
  readonly title: string;
  /** Opens and closes with its header (Coherent GT has no `<details>`); otherwise always open. */
  readonly collapsible?: boolean;
  readonly defaultOpen?: boolean;
  /** Said at the right of the header, e.g. "Inbox: 3 files" or the aircraft's name. */
  readonly summary?: string | undefined;
  /** An icon before the title. */
  readonly icon?: SectionIconKind | undefined;
  readonly children: ComponentChildren;
}

/**
 * A card of Settings, such as "Work folder": a header (a button when it folds), then rows. The
 * header's accessible name is the title alone; the summary is shown beside it.
 */
export function Section({
  title,
  collapsible = false,
  defaultOpen = true,
  summary,
  icon,
  children,
}: Props) {
  const [open, setOpen] = useState(!collapsible || defaultOpen);
  // Folded cards say what they hold; once open, the rows say it.
  const said = summary !== undefined && summary !== '' && !(collapsible && open) && (
    <span class="sd-card-summary" aria-hidden={collapsible}>
      {summary}
    </span>
  );
  return (
    <section class={`sd-card${open ? ' sd-card--open' : ''}`} aria-label={title}>
      <h3 class="sd-card-head">
        {collapsible ? (
          <button
            type="button"
            class="sd-card-toggle"
            aria-label={title}
            aria-expanded={open}
            onClick={() => {
              setOpen(!open);
            }}
          >
            {icon && <SectionIcon kind={icon} />}
            <span class="sd-card-title">{title}</span>
            {said}
            <span class={`sd-chevron${open ? ' sd-chevron--open' : ''}`} aria-hidden="true" />
          </button>
        ) : (
          <span class="sd-card-static">
            {icon && <SectionIcon kind={icon} />}
            <span class="sd-card-title">{title}</span>
            {said}
          </span>
        )}
      </h3>
      {open && <div class="sd-card-body">{children}</div>}
    </section>
  );
}

/** One setting: its name and a short hint, and its control at the right. */
export function SettingRow({
  label,
  hint,
  children,
}: {
  readonly label: string;
  readonly hint?: ComponentChildren;
  readonly children?: ComponentChildren;
}) {
  return (
    <div class="sd-row" role="group" aria-label={label}>
      <div class="sd-row-text">
        <span class="sd-row-label">{label}</span>
        {hint !== undefined && <span class="sd-row-hint">{hint}</span>}
      </div>
      {children !== undefined && <div class="sd-row-control">{children}</div>}
    </div>
  );
}
