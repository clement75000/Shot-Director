import { encodeShareCode, type Take } from '@shot-director/take-format';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { copyField } from '../clipboard.ts';
import { setSimInputFocus } from '../sim-input.ts';

interface Props {
  readonly take: Take;
  readonly onClose: () => void;
}

const FIELD_ID = 'sd-share-code';

/**
 * A take's share code (docs/ux-flows.md, "Share"): shown selected, with Copy. When the copy can't
 * reach the clipboard, the code stays selected for Ctrl+C.
 */
export function ShareCode({ take, onClose }: Props) {
  const code = useMemo(() => encodeShareCode(take), [take]);
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<boolean | null>(null);

  // A field that goes away while focused never sends blur: give the keys back to the simulator.
  useEffect(
    () => () => {
      setSimInputFocus(FIELD_ID, false);
    },
    [],
  );
  useEffect(() => {
    setCopied(null);
  }, [code]);

  const copy = (): void => {
    if (field.current) setCopied(copyField(field.current));
  };

  return (
    <div class="sd-share" role="group" aria-label={`Share ${take.title}`}>
      <label class="sd-label" htmlFor={FIELD_ID}>
        Share code for “{take.title}”
      </label>
      <div class="sd-import-row">
        <input
          ref={field}
          id={FIELD_ID}
          class="sd-input"
          type="text"
          readOnly
          spellcheck={false}
          value={code}
          onFocus={(e) => {
            e.currentTarget.select();
            setSimInputFocus(FIELD_ID, true);
          }}
          onBlur={() => {
            setSimInputFocus(FIELD_ID, false);
          }}
        />
        <button type="button" class="sd-btn sd-btn--primary" onClick={copy}>
          Copy
        </button>
        <button type="button" class="sd-btn sd-btn--secondary" onClick={onClose}>
          Close
        </button>
      </div>
      <p
        class={`sd-note${copied === null ? '' : copied ? ' sd-note--ok' : ' sd-note--bad'}`}
        role="status"
      >
        {copied === null
          ? `${String(code.length)} characters. Paste it in a chat or a comment.`
          : copied
            ? 'Copied. Paste it in a chat or a comment.'
            : 'Could not copy: the code is selected, press Ctrl+C.'}
      </p>
    </div>
  );
}
