import { encodeShareCode, type ShareableDocument } from '@shot-director/take-format';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { copyField } from '../clipboard.ts';
import { setSimInputFocus } from '../sim-input.ts';
import { ActionIcon } from './Icons.tsx';

/** What saving a file said, for the note under the code. */
export interface SaveResult {
  readonly ok: boolean;
  readonly text: string;
}

interface Props {
  /** A take, a pack (Make a pack) or a measurement (Settings). */
  readonly doc: ShareableDocument;
  /** Shows Close when given. */
  readonly onClose?: () => void;
  /** Saves it as a file in the work folder's Exports. */
  readonly onSave: (doc: ShareableDocument) => Promise<SaveResult>;
}

const FIELD_ID = 'sd-share-code';

/**
 * A take's share code (docs/ux-flows.md, "Share"): shown selected, with Copy. When the copy can't
 * reach the clipboard, the code stays selected for Ctrl+C. Save file writes it to Exports instead.
 */
export function ShareCode({ doc, onClose, onSave }: Props) {
  const code = useMemo(() => encodeShareCode(doc), [doc]);
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const [saved, setSaved] = useState<SaveResult | null>(null);
  const [saving, setSaving] = useState(false);

  // A field that goes away while focused never sends blur: give the keys back to the simulator.
  useEffect(
    () => () => {
      setSimInputFocus(FIELD_ID, false);
    },
    [],
  );
  useEffect(() => {
    setCopied(null);
    setSaved(null);
  }, [code]);

  const copy = (): void => {
    setSaved(null);
    if (field.current) setCopied(copyField(field.current));
  };
  const save = (): void => {
    setCopied(null);
    setSaving(true);
    void onSave(doc).then((result) => {
      setSaving(false);
      setSaved(result);
    });
  };

  return (
    <div class="sd-share" role="group" aria-label={`Share ${doc.title}`}>
      <label class="sd-label" htmlFor={FIELD_ID}>
        Share code for “{doc.title}”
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
          <ActionIcon kind="copy" />
          Copy
        </button>
        {onClose && (
          <button type="button" class="sd-btn sd-btn--secondary" onClick={onClose}>
            <ActionIcon kind="close" />
            Close
          </button>
        )}
      </div>
      <div class="sd-share-file">
        <button
          type="button"
          class="sd-btn sd-btn--secondary"
          onClick={save}
          disabled={saving}
          aria-label={`Save “${doc.title}” as a file`}
        >
          <ActionIcon kind="save" />
          Save file
        </button>
      </div>
      <p class={`sd-note${noteTone(copied, saved)}`} role="status">
        {saved
          ? saved.text
          : copied === null
            ? `${String(code.length)} characters. Paste it in a chat or a comment.`
            : copied
              ? 'Copied. Paste it in a chat or a comment.'
              : 'Could not copy: the code is selected, press Ctrl+C.'}
      </p>
    </div>
  );
}

function noteTone(copied: boolean | null, saved: SaveResult | null): string {
  const ok = saved ? saved.ok : copied;
  return ok === null ? '' : ok ? ' sd-note--ok' : ' sd-note--bad';
}
