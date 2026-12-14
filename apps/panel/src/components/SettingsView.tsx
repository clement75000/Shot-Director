import type { FitProfile, ShareableDocument } from '@shot-director/take-format';
import { useEffect, useRef, useState } from 'preact/hooks';
import { copyField } from '../clipboard.ts';
import { WORK_FOLDER_PATHS } from '../model/files.ts';
import { alongLabel } from '../model/measure.ts';
import { DEFAULT_RING_M, ringLabel, type Rings } from '../model/rings.ts';
import type { KeptProfile, Status } from '../protocol.ts';
import { setSimInputFocus } from '../sim-input.ts';
import { KeptMeasurements } from './KeptMeasurements.tsx';
import { RingSetting } from './RingSetting.tsx';
import type { SaveResult } from './ShareCode.tsx';

/** What the work folder holds, by name; `null` while it is being read or could not be. */
export interface FolderList {
  readonly inbox: readonly string[];
  readonly exports: readonly string[];
}

interface Props {
  /** Lists the take files in Inbox and Exports (`error` when the folder can't be used). Keep it
   *  stable (useCallback): the folder is read again whenever it changes. */
  readonly onList: () => Promise<FolderList | { readonly error: string }>;
  /** Imports the Inbox files, and says how it went. */
  readonly onInbox: () => Promise<{ readonly ok: boolean; readonly text: string }>;
  readonly rings: Rings;
  /** The aircraft flown now, by its ring key; `null` while none is known. */
  readonly ringKey: string | null;
  readonly onRing: (key: string, m: number) => void;
  /** The aircraft flown now, for its length and nose; `null` while none is known. */
  readonly aircraft: Status['aircraft'];
  /** Opens Measure, for this aircraft's length and nose. */
  readonly onMeasure: () => void;
  /** The measurements the module keeps (stable: read on opening). */
  readonly onProfiles: () => Promise<readonly KeptProfile[] | { readonly error: string }>;
  readonly onForgetProfile: (
    profile: KeptProfile,
  ) => Promise<{ readonly ok: boolean; readonly text: string }>;
  readonly onKeepProfiles: (
    profiles: readonly FitProfile[],
  ) => Promise<{ readonly ok: boolean; readonly text: string }>;
  /** Saves a shared measurement as a file in Exports. */
  readonly onSave: (doc: ShareableDocument) => Promise<SaveResult>;
  /** The module's version, when it answers. */
  readonly module: string | undefined;
  readonly onClose: () => void;
}

const plural = (n: number, one: string): string => `${String(n)} ${one}${n === 1 ? '' : 's'}`;

/**
 * Settings (docs/ux-flows.md, "Settings"): where the work folder is, what waits in its Inbox, the
 * LOD ring of each aircraft, and the length and nose of this one (Measure). Opening the folder or picking a file needs Windows, which the
 * panel can't reach: App-Installer does that.
 */
export function SettingsView({
  onList,
  onInbox,
  rings,
  ringKey,
  onRing,
  aircraft,
  onMeasure,
  onProfiles,
  onForgetProfile,
  onKeepProfiles,
  onSave,
  module,
  onClose,
}: Props) {
  const [folder, setFolder] = useState<FolderList | { readonly error: string } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [imports, setImports] = useState(0);

  const list = (): Promise<void> =>
    onList().then((result) => {
      setFolder(result);
    });
  // Read on opening (`onList` is stable); Import and Refresh read again.
  useEffect(() => {
    void onList().then(setFolder);
  }, [onList]);

  const importInbox = (): void => {
    setBusy(true);
    setMessage(null);
    void onInbox()
      .then((result) => {
        setMessage(result);
        setImports((n) => n + 1);
        return list();
      })
      .then(() => {
        setBusy(false);
      });
  };

  const others = Object.keys(rings)
    .filter((k) => k !== ringKey)
    .sort();

  return (
    <section class="sd-shape sd-settings" aria-label="Settings">
      <div class="sd-shape-head">
        <h2 class="sd-shape-title">Settings</h2>
        <button type="button" class="sd-btn sd-btn--secondary" onClick={onClose}>
          Back to takes
        </button>
      </div>
      <div class="sd-shape-body">
        <h3 class="sd-label">Work folder</h3>
        <p class="sd-muted sd-settings-text">
          Put .sdtake, .sdpack and .sdfit files in its Inbox to import them. Save file puts takes
          and measurements in its Exports. Paste the path in File Explorer’s address bar to open it
          (MSFS 2020).
        </p>
        {WORK_FOLDER_PATHS.map((p) => (
          <CopyPath key={p.store} store={p.store} path={p.path} />
        ))}
        <div class="sd-settings-files" role="status">
          {folder === null
            ? 'Reading the folder…'
            : 'error' in folder
              ? folder.error
              : `Inbox: ${folder.inbox.length === 0 ? 'empty' : plural(folder.inbox.length, 'file')} · Exports: ${plural(folder.exports.length, 'file')}`}
        </div>
        <div class="sd-share-file">
          <button
            type="button"
            class="sd-btn sd-btn--secondary"
            onClick={importInbox}
            disabled={busy}
            aria-label="Import the files in the Inbox folder"
          >
            Import Inbox files
          </button>
          <button
            type="button"
            class="sd-btn sd-btn--secondary sd-settings-refresh"
            onClick={() => {
              setMessage(null);
              void list();
            }}
            aria-label="Read the work folder again"
          >
            Refresh
          </button>
        </div>
        {message && (
          <p class={message.ok ? 'sd-note sd-note--ok' : 'sd-note sd-note--bad'} role="status">
            {message.text}
          </p>
        )}

        <h3 class="sd-label sd-settings-section">Aircraft</h3>
        <p class="sd-muted sd-settings-text">
          How far out the simulator still draws the full aircraft. Fixed cameras let go past it, and
          Shape warns. It is kept per aircraft type, {DEFAULT_RING_M} m until you set it.
        </p>
        <RingSetting
          ringM={ringKey === null ? DEFAULT_RING_M : (rings[ringKey] ?? DEFAULT_RING_M)}
          aircraft={ringKey === null ? null : ringLabel(ringKey)}
          onChange={(m) => {
            if (ringKey !== null) onRing(ringKey, m);
          }}
        />
        <div class="sd-ring" role="group" aria-label="Length and nose of this aircraft">
          <div class="sd-ring-text">
            <span class="sd-label">Fit</span>
            <span class="sd-muted sd-ring-for">
              {aircraft?.lengthM && aircraft.noseM !== undefined
                ? `${aircraft.lengthM.toFixed(1)} m long, nose ${alongLabel(aircraft.noseM)} · ${aircraft.fit === 'measured' ? 'measured' : 'estimated'}`
                : 'Waiting for the aircraft'}
            </span>
          </div>
          <button
            type="button"
            class="sd-btn sd-btn--secondary"
            disabled={ringKey === null}
            onClick={onMeasure}
          >
            {aircraft?.fit === 'measured' ? 'Measure again' : 'Measure'}
          </button>
        </div>
        <KeptMeasurements
          onList={onProfiles}
          onForget={onForgetProfile}
          onKeep={onKeepProfiles}
          onSave={onSave}
          version={`${aircraft?.fit ?? ''}:${String(aircraft?.lengthM ?? 0)}:${String(aircraft?.noseM ?? 0)}:${String(imports)}`}
        />
        {others.length > 0 && (
          <ul class="sd-settings-rings" aria-label="Rings set for other aircraft">
            {others.map((k) => (
              <li key={k} class="sd-settings-ring">
                <span class="sd-settings-ring-name">
                  {ringLabel(k)} · {rings[k]} m
                </span>
                <button
                  type="button"
                  class="sd-btn sd-btn--secondary"
                  aria-label={`Reset the ring for the ${ringLabel(k)}`}
                  onClick={() => {
                    onRing(k, DEFAULT_RING_M);
                  }}
                >
                  Reset
                </button>
              </li>
            ))}
          </ul>
        )}

        <h3 class="sd-label sd-settings-section">About</h3>
        <p class="sd-muted sd-settings-text">
          {module === undefined ? 'The module is not answering.' : `Module ${module}.`} Takes are
          kept in the simulator’s storage; files are for sharing.
        </p>
      </div>
    </section>
  );
}

/** A path, selectable, with Copy. */
function CopyPath({ store, path }: { readonly store: string; readonly path: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const id = `sd-path-${store.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  useEffect(
    () => () => {
      setSimInputFocus(id, false);
    },
    [id],
  );
  return (
    <div class="sd-settings-path">
      <label class="sd-muted" htmlFor={id}>
        {store}
        {copied === null ? '' : copied ? ' · copied' : ' · press Ctrl+C'}
      </label>
      <div class="sd-import-row">
        <input
          ref={field}
          id={id}
          class="sd-input"
          type="text"
          readOnly
          spellcheck={false}
          value={path}
          onFocus={(e) => {
            e.currentTarget.select();
            setSimInputFocus(id, true);
          }}
          onBlur={() => {
            setSimInputFocus(id, false);
          }}
        />
        <button
          type="button"
          class="sd-btn sd-btn--primary"
          aria-label={`Copy the ${store} path`}
          onClick={() => {
            if (field.current) setCopied(copyField(field.current));
          }}
        >
          Copy
        </button>
      </div>
    </div>
  );
}
