import { decodeShareCode, documentTakes, type Take } from '@shot-director/take-format';
import { useState } from 'preact/hooks';
import { importMessage } from '../model/library.ts';
import { setSimInputFocus } from '../sim-input.ts';

interface Props {
  readonly onImport: (takes: readonly Take[]) => void;
  /** The aircraft type flown now (`ATC MODEL`), when known. */
  readonly model: string | undefined;
}

const FIELD_ID = 'sd-import-code';

/** Paste a share code (SD1.…) to add its takes to the library. */
export function ImportCode({ onImport, model }: Props) {
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = (event: Event): void => {
    event.preventDefault();
    const result = decodeShareCode(code);
    if (!result.ok) {
      setMessage({ ok: false, text: result.error });
      return;
    }
    const takes = documentTakes(result.value);
    onImport(takes);
    setCode('');
    setMessage({ ok: true, text: importMessage(takes, model) });
  };

  return (
    <form class="sd-import" onSubmit={submit}>
      <label class="sd-label" htmlFor={FIELD_ID}>
        Share code
      </label>
      <div class="sd-import-row">
        <input
          id={FIELD_ID}
          class="sd-input"
          type="text"
          placeholder="Paste a code starting with SD1."
          autocomplete="off"
          spellcheck={false}
          value={code}
          onInput={(e) => {
            setCode(e.currentTarget.value);
            setMessage(null);
          }}
          onFocus={() => {
            setSimInputFocus(FIELD_ID, true);
          }}
          onBlur={() => {
            setSimInputFocus(FIELD_ID, false);
          }}
        />
        <button type="submit" class="sd-btn sd-btn--secondary" disabled={code.trim() === ''}>
          Import
        </button>
      </div>
      {message && (
        <p class={message.ok ? 'sd-note sd-note--ok' : 'sd-note sd-note--bad'} role="status">
          {message.text}
        </p>
      )}
    </form>
  );
}
