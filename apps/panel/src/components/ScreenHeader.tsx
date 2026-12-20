interface Props {
  readonly title: string;
  readonly onBack: () => void;
  /** "Back to takes" by default; "Back" for a page opened from another page. */
  readonly backLabel?: string;
}

/**
 * A page's way back and its title, the same on every page: an arrow before the title, named by
 * its label (said, and shown on hover).
 */
export function ScreenHeader({ title, onBack, backLabel = 'Back to takes' }: Props) {
  return (
    <div class="sd-shape-head">
      <button
        type="button"
        class="sd-btn sd-btn--secondary sd-btn--back"
        aria-label={backLabel}
        title={backLabel}
        onClick={onBack}
      >
        <svg class="sd-back-icon" width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
          <line x1={16} y1={10} x2={4} y2={10} />
          <polyline points="9,4.5 3.5,10 9,15.5" fill="none" />
        </svg>
      </button>
      <h2 class="sd-shape-title">{title}</h2>
    </div>
  );
}
