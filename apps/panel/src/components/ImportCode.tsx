import {
  decodeShareCode,
  type FitFile,
  type Take,
  type ViewsFile,
} from '@shot-director/take-format';
import { viewMapsMessage } from '../model/files.ts';
import { useState } from 'preact/hooks';
import { importMessage } from '../model/library.ts';
import { setSimInputFocus } from '../sim-input.ts';
import { ActionIcon } from './Icons.tsx';

interface Props {
  readonly onImport: (takes: readonly Take[]) => void;
  /** Keeps the measurements of a fit profiles code in the module, and says how it went. */
  readonly onImportFit: (fit: FitFile) => Promise<{ readonly ok: boolean; readonly text: string }>;
  /** Keeps the view maps of a views code. */
  readonly onImportViews: (views: ViewsFile) => void;
  /** Imports the take files in the work folder's Inbox, and says how it went. */
  readonly onInbox: () => Promise<{ readonly ok: boolean; readonly text: string }>;
  /** The aircraft type flown now (`ATC MODEL`), when known. */
  readonly model: string | undefined;
  /** What waits in the Inbox, e.g. "3 files", when known. */
  readonly inboxCount?: string | undefined;
}

const FIELD_ID = 'sd-import-code';

/**
 * Paste a share code (SD1.…), or import the Inbox files, to add takes to the library, or keep an
 * aircraft's measurement.
 */
export function ImportCode({
  onImport,
  onImportFit,
  onImportViews,
  onInbox,
  model,
  inboxCount,
}: Props) {
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [reading, setReading] = useState(false);

  const inbox = (): void => {
    setMessage(null);
    setReading(true);
    void onInbox().then((result) => {
      setReading(false);
      setMessage(result);
    });
  };

  const submit = (event: Event): void => {
    event.preventDefault();
    if (code.trim() === '') {
      setMessage({ ok: false, text: 'Paste a code first: it starts with SD1.' });
      return;
    }
    const result = decodeShareCode(code);
    if (!result.ok) {
      setMessage({ ok: false, text: result.error });
      return;
    }
    const doc = result.value;
    switch (doc.kind) {
      case 'fit':
        void onImportFit(doc.fit).then((kept) => {
          if (kept.ok) setCode('');
          setMessage(kept);
        });
        return;
      case 'views':
        onImportViews(doc.views);
        setCode('');
        setMessage({ ok: true, text: viewMapsMessage(doc.views.aircraft) });
        return;
      case 'take':
      case 'pack': {
        const takes = doc.kind === 'take' ? [doc.take] : doc.pack.takes;
        onImport(takes);
        setCode('');
        setMessage({ ok: true, text: importMessage(takes, model) });
        return;
      }
    }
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
        <button type="submit" class="sd-btn sd-btn--primary">
          <ActionIcon kind="import" />
          Import
        </button>
      </div>
      <div class="sd-share-file">
        <button
          type="button"
          class="sd-btn sd-btn--secondary"
          onClick={inbox}
          disabled={reading}
          aria-label="Import the files in the Inbox folder"
        >
          <ActionIcon kind="inbox" />
          {reading ? 'Importing…' : 'Import Inbox files'}
        </button>
        {inboxCount !== undefined && (
          <span class="sd-muted sd-inbox-count">Inbox: {inboxCount}</span>
        )}
      </div>
      {message && (
        <p class={message.ok ? 'sd-note sd-note--ok' : 'sd-note sd-note--bad'} role="status">
          {message.text}
        </p>
      )}
    </form>
  );
}
