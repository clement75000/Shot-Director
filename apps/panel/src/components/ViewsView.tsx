import {
  ROLE_LABELS,
  viewsFile,
  type NamedView,
  type ShareableDocument,
  type ViewMap,
  type ViewRole,
} from '@shot-director/take-format';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { ringLabel } from '../model/rings.ts';
import {
  ROLE_ORDER,
  currentViews,
  emptyMapFor,
  scanSteps,
  showsView,
  viewPlace,
  viewSays,
  withView,
  withViewMap,
  type ScanStep,
} from '../model/views.ts';
import type { Status } from '../protocol.ts';
import { setSimInputFocus } from '../sim-input.ts';
import { ScreenHeader } from './ScreenHeader.tsx';
import { Section } from './Section.tsx';
import { ShareCode, type SaveResult } from './ShareCode.tsx';
import { ActionIcon } from './Icons.tsx';

interface Props {
  readonly status: Status | null;
  /** The aircraft flown now, by its key (`model:A310`); `null` while none is known. */
  readonly aircraftKey: string | null;
  /** The player's view maps, every aircraft. */
  readonly maps: readonly ViewMap[];
  readonly onMaps: (maps: readonly ViewMap[]) => void;
  /** Shows one of the aircraft's views (a one-view take). */
  readonly onShow: (view: ScanStep, name: string) => void;
  readonly onStop: () => void;
  readonly onSave: (doc: ShareableDocument) => Promise<SaveResult>;
  readonly onClose: () => void;
  /** The clock (tests pass their own). */
  readonly now?: () => number;
}

/** How long a scan waits for a view to show before it takes the view for one that isn't there. */
export const SCAN_WAIT_MS = 2500;
/**
 * How long the camera must hold a view before it counts as shown. Asked for a view it does not
 * have, the simulator reports it for a frame, then the one it shows instead.
 */
export const SCAN_SHOWN_MS = 1000;

const NAME_ID = 'sd-view-name';

/** A view being named: from the screen, a scan, or the list. */
interface Draft {
  readonly type: ScanStep['type'];
  readonly index: number;
  readonly name: string;
  readonly role: ViewRole | undefined;
}

interface Scan {
  readonly steps: readonly ScanStep[];
  readonly at: number;
  /** Showing: waiting for the camera; naming: the player names it. */
  readonly phase: 'showing' | 'naming';
  readonly found: number;
  /** When the step's view was asked for (ms). */
  readonly since: number;
  /** Since when the camera has shown it without a break (ms), or null. */
  readonly seen: number | null;
}

/**
 * Views (docs/ux-flows.md, "Views"): what this aircraft's own views show. The player names a view
 * and says what it shows (its role), so takes made on another aircraft find the same view here.
 * Built-in maps come first; the player's names replace them, and can be shared.
 */
export function ViewsView({
  status,
  aircraftKey,
  maps,
  onMaps,
  onShow,
  onStop,
  onSave,
  onClose,
  now = Date.now,
}: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [sharing, setSharing] = useState(false);
  const { views, builtIn } = currentViews(status, maps);
  const target = emptyMapFor(status);
  const camera = status?.camera ?? null;
  const onScreen =
    camera?.view !== undefined && camera.view !== null && camera.index !== undefined
      ? { type: camera.view, index: camera.index }
      : null;
  const name = aircraftKey === null ? null : ringLabel(aircraftKey);
  const own = !builtIn && views.length > 0;

  // A field that goes away while focused never sends blur: give the keys back to the simulator.
  useEffect(
    () => () => {
      setSimInputFocus(NAME_ID, false);
    },
    [],
  );

  const known = (type: ScanStep['type'], index: number): NamedView | undefined =>
    views.find((v) => v.type === type && v.index === index);
  const draftFor = (step: ScanStep): Draft => {
    const k = known(step.type, step.index);
    return { ...step, name: k?.name ?? viewPlace(step), role: k?.role };
  };

  // Scan: show each view; once the camera shows it, name it. A view that never shows (the counts
  // are an upper bound, and an index past the last shows the last) is skipped.
  const step = scan ? scan.steps[scan.at] : undefined;
  const advance = useCallback(
    (from: Scan, found: number): void => {
      const at = from.at + 1;
      const next = from.steps[at];
      setDraft(null);
      if (!next) {
        setScan(null);
        onStop();
        return;
      }
      setScan({ ...from, at, phase: 'showing', found, since: now(), seen: null });
      onShow(next, viewPlace(next));
    },
    [onShow, onStop, now],
  );
  // The camera holds the step's view: name it.
  if (scan?.phase === 'showing' && step) {
    const shows = showsView(status, step);
    if (!shows && scan.seen !== null) setScan({ ...scan, seen: null });
    else if (shows && scan.seen === null) setScan({ ...scan, seen: now() });
    else if (shows && scan.seen !== null && now() - scan.seen >= SCAN_SHOWN_MS) {
      setScan({ ...scan, phase: 'naming' });
      setDraft(draftFor(step));
    }
  }
  // It never shows: skip it. (Status comes several times a second: wait from when it was asked.)
  useEffect(() => {
    if (scan?.phase !== 'showing' || scan.seen !== null) return;
    const timer = setTimeout(
      () => {
        advance(scan, scan.found);
      },
      Math.max(0, scan.since + SCAN_WAIT_MS - now()),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [scan, advance, now]);

  const startScan = (): void => {
    const steps = scanSteps(status?.aircraft?.views);
    const first = steps[0];
    if (!first) return;
    setSharing(false);
    setScan({ steps, at: 0, phase: 'showing', found: 0, since: now(), seen: null });
    onShow(first, viewPlace(first));
  };
  const stopScan = (): void => {
    setScan(null);
    setDraft(null);
    onStop();
  };
  const keep = (d: Draft): void => {
    if (!target) return;
    const view: NamedView = {
      name: d.name.trim() === '' ? viewPlace(d) : d.name.trim().slice(0, 40),
      type: d.type,
      index: d.index,
      ...(d.role === undefined ? {} : { role: d.role }),
    };
    onMaps(withViewMap(maps, target, withView(views, view)));
    if (scan) advance(scan, scan.found + 1);
    else setDraft(null);
  };
  const remove = (v: NamedView): void => {
    if (!target) return;
    onMaps(
      withViewMap(
        maps,
        target,
        views.filter((w) => w !== v),
      ),
    );
  };
  const forget = (): void => {
    if (!target) return;
    onMaps(withViewMap(maps, target, []));
    setSharing(false);
  };

  const counts = status?.aircraft?.views;
  const scanSize = scanSteps(counts).length;
  const shared: ViewMap | null =
    target && views.length > 0 ? { ...target, views: [...views] } : null;

  return (
    <section class="sd-shape sd-views" aria-label="Views">
      <ScreenHeader title="Views" onBack={onClose} backLabel="Back" />
      <div class="sd-shape-body">
        <p class="sd-muted sd-views-intro">
          Say what this aircraft’s own views show: takes made on another aircraft then find the same
          view here.
        </p>
        <Section
          title={name === null ? 'This aircraft' : `The ${name}`}
          icon="aircraft"
          summary={
            name === null
              ? 'Waiting for the aircraft'
              : views.length === 0
                ? 'No views named'
                : `${String(views.length)} views · ${builtIn ? 'built in' : 'yours'}`
          }
        >
          {draft && (
            <ViewDraft
              draft={draft}
              scanning={scan !== null}
              progress={scan ? `${String(scan.at + 1)} of ${String(scan.steps.length)}` : ''}
              onChange={setDraft}
              onKeep={() => {
                keep(draft);
              }}
              onSkip={() => {
                if (scan) advance(scan, scan.found);
                else setDraft(null);
              }}
              onStop={scan ? stopScan : undefined}
            />
          )}
          {scan && !draft && step && (
            <div class="sd-row" role="status">
              <div class="sd-row-text">
                <span class="sd-row-label">Looking for {viewPlace(step)}…</span>
                <span class="sd-row-hint">
                  {String(scan.at + 1)} of {String(scan.steps.length)}
                </span>
              </div>
              <div class="sd-row-control">
                <button type="button" class="sd-btn sd-btn--secondary" onClick={stopScan}>
                  <ActionIcon kind="stop" />
                  Stop scan
                </button>
              </div>
            </div>
          )}
          {!scan && !draft && (
            <div class="sd-views-actions">
              <button
                type="button"
                class="sd-btn sd-btn--primary"
                disabled={onScreen === null || target === null}
                onClick={() => {
                  if (onScreen) setDraft(draftFor(onScreen));
                }}
              >
                <ActionIcon kind="tag" />
                Name the view on screen
              </button>
              <button
                type="button"
                class="sd-btn sd-btn--secondary"
                disabled={scanSize === 0 || target === null}
                aria-label="Scan the aircraft’s views one by one"
                onClick={startScan}
              >
                <ActionIcon kind="scan" />
                Scan
              </button>
            </div>
          )}
          {!scan && !draft && (
            <p class="sd-row-hint sd-views-hint">
              {onScreen
                ? `On screen: ${viewPlace(onScreen)}${known(onScreen.type, onScreen.index) ? ` (${known(onScreen.type, onScreen.index)?.name ?? ''})` : ''}.`
                : 'Pick a cockpit seat or a fixed camera in the simulator to name it.'}
              {scanSize > 0 &&
                ` Scan shows its seats and cameras one by one: up to ${String(scanSize)}.`}
            </p>
          )}
          <ul class="sd-rows" aria-label="Named views">
            {views.length === 0 && (
              <li class="sd-row-empty">No views named for this aircraft yet.</li>
            )}
            {views.map((v) => (
              <li key={`${v.type}-${String(v.index)}`} class="sd-row">
                <div class="sd-row-text">
                  <span class="sd-row-label">{v.name}</span>
                  <span class="sd-row-hint">{viewSays(v)}</span>
                </div>
                <div class="sd-row-control">
                  <button
                    type="button"
                    class="sd-btn sd-btn--secondary sd-btn--square"
                    aria-label={`Show ${v.name}`}
                    title={`Show ${v.name}`}
                    onClick={() => {
                      onShow(v, v.name);
                    }}
                  >
                    <ActionIcon kind="eye" />
                  </button>
                  <button
                    type="button"
                    class="sd-btn sd-btn--secondary sd-btn--square"
                    aria-label={`Rename ${v.name}`}
                    title={`Rename ${v.name}`}
                    disabled={scan !== null}
                    onClick={() => {
                      setDraft({ type: v.type, index: v.index, name: v.name, role: v.role });
                    }}
                  >
                    <span class="sd-icon-edit" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="sd-btn sd-btn--secondary sd-btn--square"
                    aria-label={`Remove ${v.name}`}
                    title={`Remove ${v.name}`}
                    disabled={scan !== null}
                    onClick={() => {
                      remove(v);
                    }}
                  >
                    <span class="sd-icon-remove" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
        {shared && (
          <Section
            title="Share"
            icon="share"
            collapsible
            defaultOpen={sharing}
            summary="Code or file"
          >
            <ShareCode doc={viewsFile([shared])} onSave={onSave} />
            {own && (
              <div class="sd-share-file">
                <button
                  type="button"
                  class="sd-btn sd-btn--secondary"
                  onClick={forget}
                  aria-label={`Forget your names for the ${name ?? 'aircraft'}`}
                >
                  <ActionIcon kind="forget" />
                  Forget my names
                </button>
              </div>
            )}
          </Section>
        )}
      </div>
    </section>
  );
}

/** Naming one view: its name and what it shows. */
function ViewDraft({
  draft,
  scanning,
  progress,
  onChange,
  onKeep,
  onSkip,
  onStop,
}: {
  readonly draft: Draft;
  readonly scanning: boolean;
  readonly progress: string;
  readonly onChange: (d: Draft) => void;
  readonly onKeep: () => void;
  readonly onSkip: () => void;
  readonly onStop: (() => void) | undefined;
}) {
  const roleButton = (role: ViewRole | undefined, label: string) => (
    <button
      key={role ?? 'none'}
      type="button"
      class={`sd-role${draft.role === role ? ' sd-role--on' : ''}`}
      aria-pressed={draft.role === role}
      onClick={() => {
        onChange({ ...draft, role });
      }}
    >
      {label}
    </button>
  );
  return (
    <form
      class="sd-view-draft"
      aria-label={`Name ${viewPlace(draft)}`}
      onSubmit={(e) => {
        e.preventDefault();
        onKeep();
      }}
    >
      <label class="sd-label" htmlFor={NAME_ID}>
        {viewPlace(draft)}
        {scanning ? ` · ${progress}` : ''}
      </label>
      <input
        id={NAME_ID}
        class="sd-input"
        type="text"
        autocomplete="off"
        spellcheck={false}
        maxLength={40}
        value={draft.name}
        onInput={(e) => {
          onChange({ ...draft, name: e.currentTarget.value });
        }}
        onFocus={() => {
          setSimInputFocus(NAME_ID, true);
        }}
        onBlur={() => {
          setSimInputFocus(NAME_ID, false);
        }}
      />
      <span class="sd-label sd-view-draft-shows">It shows</span>
      <div class="sd-roles sd-roles--grid" role="group" aria-label="What the view shows">
        {ROLE_ORDER.map((r) => roleButton(r, ROLE_LABELS[r]))}
        {roleButton(undefined, 'Something else')}
      </div>
      <div class="sd-views-actions">
        <button type="submit" class="sd-btn sd-btn--primary">
          <ActionIcon kind="keep" />
          Keep
        </button>
        <button type="button" class="sd-btn sd-btn--secondary" onClick={onSkip}>
          <ActionIcon kind={scanning ? 'skip' : 'close'} />
          {scanning ? 'Skip' : 'Cancel'}
        </button>
        {onStop && (
          <button type="button" class="sd-btn sd-btn--secondary" onClick={onStop}>
            <ActionIcon kind="stop" />
            Stop scan
          </button>
        )}
      </div>
    </form>
  );
}
