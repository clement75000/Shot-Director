interface Props {
  readonly title: string;
  readonly disabled: boolean;
  /** Play was pressed and the module has not answered yet. */
  readonly starting: boolean;
  /** The id of the text that says why it can't play now. */
  readonly reasonId?: string | undefined;
  readonly onPlay: () => void;
}

/** The big play key of a row. */
export function PlayButton({ title, disabled, starting, reasonId, onPlay }: Props) {
  return (
    <button
      type="button"
      class={`sd-btn sd-btn--play${starting ? ' sd-btn--busy' : ''}`}
      disabled={disabled || starting}
      aria-busy={starting}
      aria-label={`Play ${title}`}
      aria-describedby={reasonId}
      onClick={onPlay}
    >
      {starting ? (
        <span class="sd-busy-dots" aria-hidden="true">
          …
        </span>
      ) : (
        <span class="sd-icon-play" aria-hidden="true" />
      )}
    </button>
  );
}
