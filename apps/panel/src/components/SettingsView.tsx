import type { FitProfile, ShareableDocument } from '@shot-director/take-format';
import { useEffect, useRef, useState } from 'preact/hooks';
import { copyField } from '../clipboard.ts';
import { KOFI_URL, PROJECT_URL } from '../links.ts';
import { WORK_FOLDER_PATHS } from '../model/files.ts';
import { alongLabel } from '../model/measure.ts';
import { autoRing, ringFor, ringLabel, type Rings } from '../model/rings.ts';
import { BUILT_AT, buildName, describeBuild } from '../model/version.ts';
import type { KeptProfile, Status } from '../protocol.ts';
import { setSimInputFocus } from '../sim-input.ts';
import { KeptMeasurements } from './KeptMeasurements.tsx';
import { Notice } from './Notice.tsx';
import { RingSetting } from './RingSetting.tsx';
import { ScreenHeader } from './ScreenHeader.tsx';
import { Section, SettingRow } from './Section.tsx';
import { Segmented } from './Segmented.tsx';
import type { SaveResult } from './ShareCode.tsx';
import { ActionIcon, LabelIcon, type LabelIconKind } from './Icons.tsx';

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
  readonly onRing: (key: string, m: number | null) => void;
  /** Whether takes that go past the ring are played closer in. */
  readonly keepDetailed: boolean;
  readonly onKeepDetailed: (on: boolean) => void;
  /** The aircraft flown now, for its length and nose; `null` while none is known. */
  readonly aircraft: Status['aircraft'];
  /** Opens Measure, for this aircraft's length and nose. */
  readonly onMeasure: () => void;
  /** Opens Views, to name what this aircraft's own views show. */
  readonly onViews: () => void;
  /** What Views says of this aircraft, e.g. "17 views · built in". */
  readonly viewsText: string;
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
 * LOD ring of each aircraft, and the length and nose of this one (Measure). This aircraft comes
 * first; the rest is folded until opened. Opening the folder or picking a file needs Windows,
 * which the panel can't reach: App-Installer does that.
 */
export function SettingsView({
  onList,
  onInbox,
  rings,
  ringKey,
  onRing,
  keepDetailed,
  onKeepDetailed,
  aircraft,
  onMeasure,
  onViews,
  viewsText,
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
  /** Which store's path shows: the module can't tell where MSFS 2020 came from. */
  const [store, setStore] = useState(WORK_FOLDER_PATHS[0]?.store ?? '');
  /** How many measurements are kept, for the folded card's header. */
  const [kept, setKept] = useState<number | null>(null);
  const keptVersion = `${aircraft?.fit ?? ''}:${String(aircraft?.lengthM ?? 0)}:${String(aircraft?.noseM ?? 0)}:${String(imports)}`;
  useEffect(() => {
    let live = true;
    void onProfiles().then((result) => {
      if (live) setKept('error' in result ? null : result.length);
    });
    return () => {
      live = false;
    };
  }, [onProfiles, keptVersion]);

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

  const autoM = autoRing(aircraft?.wingspanM);
  const others = Object.keys(rings)
    .filter((k) => k !== ringKey)
    .sort();

  const inboxText =
    folder === null || 'error' in folder
      ? null
      : folder.inbox.length === 0
        ? 'empty'
        : plural(folder.inbox.length, 'file');
  const path = WORK_FOLDER_PATHS.find((p) => p.store === store) ?? WORK_FOLDER_PATHS[0];
  const fitText =
    aircraft === null
      ? 'Waiting for the aircraft'
      : aircraft.lengthM && aircraft.noseM !== undefined
        ? `${aircraft.lengthM.toFixed(1)} m long, nose ${alongLabel(aircraft.noseM)} · ${aircraft.fit === 'measured' ? 'measured' : 'estimated'}`
        : 'Size unknown: measure it';
  const folderText =
    folder === null
      ? 'Reading the folder…'
      : 'error' in folder
        ? folder.error
        : `Inbox: ${folder.inbox.length === 0 ? 'empty' : plural(folder.inbox.length, 'file')} · Exports: ${plural(folder.exports.length, 'file')}`;

  return (
    <section class="sd-shape sd-settings" aria-label="Settings">
      <ScreenHeader title="Settings" onBack={onClose} />
      <div class="sd-shape-body">
        <Section
          title="This aircraft"
          icon="aircraft"
          summary={ringKey === null ? 'Waiting for the aircraft' : ringLabel(ringKey)}
        >
          <RingSetting
            ringM={ringFor(rings, ringKey, aircraft?.wingspanM)}
            autoM={autoM}
            aircraft={ringKey === null ? null : ringLabel(ringKey)}
            hint={`Full detail up to here; fixed cameras let go past it. Automatic: ${String(autoM)} m.`}
            onChange={(m) => {
              if (ringKey !== null) onRing(ringKey, m);
            }}
          />
          <SettingRow
            label="Keep it detailed"
            hint="Takes that go past the ring play closer in, except the ones you shaped. For one wide shot, press Closer on its row."
          >
            <Segmented
              label="Keep the aircraft detailed"
              value={keepDetailed ? 'on' : 'off'}
              options={[
                { value: 'on', label: 'On' },
                { value: 'off', label: 'Off' },
              ]}
              onChange={(picked) => {
                onKeepDetailed(picked === 'on');
              }}
            />
          </SettingRow>
          <div class="sd-ring" role="group" aria-label="Length and nose of this aircraft">
            <div class="sd-ring-text">
              <span class="sd-label">Fit</span>
              <span class="sd-muted sd-ring-for">{fitText}</span>
            </div>
            <button
              type="button"
              class="sd-btn sd-btn--secondary sd-btn--ring-action"
              disabled={ringKey === null}
              onClick={onMeasure}
            >
              <ActionIcon kind="measure" />
              {aircraft?.fit === 'measured' ? 'Measure again' : 'Measure'}
            </button>
          </div>
          <div class="sd-ring" role="group" aria-label="Views of this aircraft">
            <div class="sd-ring-text">
              <span class="sd-label">Views</span>
              <span class="sd-muted sd-ring-for">{viewsText}</span>
            </div>
            <button
              type="button"
              class="sd-btn sd-btn--secondary sd-btn--ring-action"
              disabled={ringKey === null}
              aria-label="Name this aircraft’s views"
              onClick={onViews}
            >
              <ActionIcon kind="tag" />
              Name views
            </button>
          </div>
        </Section>

        <Section
          title="Measured aircraft"
          icon="measured"
          collapsible
          defaultOpen={false}
          summary={kept === null ? undefined : kept === 0 ? 'None yet' : `${String(kept)} aircraft`}
        >
          <KeptMeasurements
            onList={onProfiles}
            onForget={onForgetProfile}
            onKeep={onKeepProfiles}
            onSave={onSave}
            version={keptVersion}
          />
        </Section>

        {others.length > 0 && (
          <Section
            title="Other aircraft"
            icon="hangar"
            collapsible
            defaultOpen={false}
            summary={`${plural(others.length, 'ring')} set`}
          >
            <ul class="sd-rows" aria-label="Rings set for other aircraft">
              {others.map((k) => (
                <li key={k} class="sd-row">
                  <div class="sd-row-text">
                    <span class="sd-row-label">{ringLabel(k)}</span>
                    <span class="sd-row-hint">LOD ring {rings[k]} m</span>
                  </div>
                  <div class="sd-row-control">
                    <button
                      type="button"
                      class="sd-btn sd-btn--secondary"
                      aria-label={`Reset the ring for the ${ringLabel(k)}`}
                      onClick={() => {
                        onRing(k, null);
                      }}
                    >
                      <ActionIcon kind="reset" />
                      Reset
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section
          title="Work folder"
          icon="folder"
          collapsible
          defaultOpen={false}
          summary={inboxText === null ? undefined : `Inbox: ${inboxText}`}
        >
          <SettingRow
            label="Inbox"
            hint={
              <span class="sd-settings-files" role="status">
                {folderText}
              </span>
            }
          >
            <button
              type="button"
              class="sd-btn sd-btn--secondary"
              onClick={importInbox}
              disabled={busy}
              aria-label="Import the files in the Inbox folder"
            >
              <ActionIcon kind="import" />
              {busy ? 'Importing…' : 'Import'}
            </button>
            <button
              type="button"
              class="sd-btn sd-btn--secondary"
              onClick={() => {
                setMessage(null);
                void list();
              }}
              aria-label="Read the work folder again"
            >
              <ActionIcon kind="refresh" />
              Refresh
            </button>
          </SettingRow>
          {message && <Notice text={message.text} tone={message.ok ? 'ok' : 'bad'} />}
          <div class="sd-row sd-row--stacked">
            <div class="sd-row-head">
              <div class="sd-row-text">
                <span class="sd-row-label">Where it is</span>
                <span class="sd-row-hint">
                  Paste the path in File Explorer’s address bar. Drop .sdtake, .sdpack, .sdfit and
                  .sdviews files in Inbox; Save file writes to Exports.
                </span>
              </div>
            </div>
            {WORK_FOLDER_PATHS.length > 1 && (
              <Segmented
                label="Where MSFS 2020 came from"
                value={store}
                options={WORK_FOLDER_PATHS.map((p) => ({ value: p.store, label: p.store }))}
                onChange={setStore}
              />
            )}
            {path && (
              <CopyField
                key={path.store}
                label={path.store}
                value={path.path}
                copyName={`Copy the ${path.store} path`}
              />
            )}
          </div>
        </Section>

        <Section
          title="About"
          icon="about"
          collapsible
          defaultOpen={false}
          summary={module === undefined ? undefined : buildName(module)}
        >
          <SettingRow
            label="Version"
            hint={
              module === undefined ? 'The module is not answering' : describeBuild(module, BUILT_AT)
            }
          />
          <p class="sd-settings-about">
            Takes are kept in the simulator’s storage; files are for sharing. Free and open source
            (GPL-3.0).
          </p>
          <div class="sd-row sd-row--stacked">
            <div class="sd-row-head">
              <div class="sd-row-text">
                <span class="sd-row-label">Support Shot Director</span>
                <span class="sd-row-hint">
                  If it helps your videos, a coffee on Ko-fi keeps it going. The simulator can’t
                  open a browser: copy the link and paste it in yours.
                </span>
              </div>
            </div>
            <CopyField
              label="Ko-fi"
              icon="coffee"
              value={KOFI_URL}
              copyName="Copy the Ko-fi link"
            />
            <CopyField
              label="Source, issues and releases"
              icon="code"
              value={PROJECT_URL}
              copyName="Copy the project link"
            />
          </div>
        </Section>
      </div>
    </section>
  );
}

/** A path or a link, selectable, with Copy. */
function CopyField({
  label,
  icon,
  value,
  copyName,
}: {
  readonly label: string;
  /** An icon before the label: what the link is. */
  readonly icon?: LabelIconKind | undefined;
  readonly value: string;
  /** The Copy button's accessible name, e.g. "Copy the Steam path". */
  readonly copyName: string;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const id = `sd-copy-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  useEffect(
    () => () => {
      setSimInputFocus(id, false);
    },
    [id],
  );
  return (
    <div class="sd-settings-path">
      <label class="sd-muted sd-copy-label" htmlFor={id}>
        {icon && <LabelIcon kind={icon} />}
        <span>
          {label}
          {copied === null ? '' : copied ? ' · copied' : ' · press Ctrl+C'}
        </span>
      </label>
      <div class="sd-import-row">
        <input
          ref={field}
          id={id}
          class="sd-input"
          type="text"
          readOnly
          spellcheck={false}
          value={value}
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
          class="sd-btn sd-btn--secondary"
          aria-label={copyName}
          onClick={() => {
            if (field.current) setCopied(copyField(field.current));
          }}
        >
          <ActionIcon kind="copy" />
          Copy
        </button>
      </div>
    </div>
  );
}
