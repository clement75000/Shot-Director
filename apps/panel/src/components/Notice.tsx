import { ActionIcon } from './Icons.tsx';

interface Props {
  readonly text: string;
  readonly tone: 'ok' | 'bad';
  readonly undo?: (() => void) | undefined;
  /** Shows ✕ when given. */
  readonly onDismiss?: (() => void) | undefined;
}

/**
 * One line saying how something went, with Undo when it can be undone. An `ok` one is a polite
 * status; a `bad` one an alert.
 */
export function Notice({ text, tone, undo, onDismiss }: Props) {
  return (
    <div class={`sd-note sd-note--${tone} sd-notice`} role={tone === 'ok' ? 'status' : 'alert'}>
      <span class="sd-notice-text">{text}</span>
      {undo && (
        <button type="button" class="sd-btn sd-btn--secondary" onClick={undo}>
          Undo
        </button>
      )}
      {onDismiss && (
        <button
          type="button"
          class="sd-btn sd-btn--row sd-notice-close"
          aria-label="Dismiss"
          onClick={onDismiss}
        >
          <ActionIcon kind="close" />
        </button>
      )}
    </div>
  );
}
