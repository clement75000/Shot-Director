interface Props {
  readonly title: string;
  readonly onBack: () => void;
  /** "Back to takes" by default; "Back" for a page opened from another page. */
  readonly backLabel?: string;
}

/** A page's title and its way back, the same on every page. */
export function ScreenHeader({ title, onBack, backLabel = 'Back to takes' }: Props) {
  return (
    <div class="sd-shape-head">
      <h2 class="sd-shape-title">{title}</h2>
      <button type="button" class="sd-btn sd-btn--secondary" onClick={onBack}>
        {backLabel}
      </button>
    </div>
  );
}
