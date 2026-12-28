import {
  builtInTakes,
  serializeDocument,
  type FitProfile,
  type ShareableDocument,
  type Take,
  type ViewMap,
} from '@shot-director/take-format';
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { Bridge } from '../bridge.ts';
import { useStatus } from '../hooks/use-status.ts';
import {
  BUILT_IN_ENTRIES,
  availability,
  endMessage,
  entriesForAircraft,
  entry,
  groupEntries,
  mergeImported,
  upsertEntry,
  type LibraryEntry,
  type SequenceRecipe,
  type ShapeRecipe,
} from '../model/library.ts';
import { armCommand, cueMessage, savedCues, type Cue } from '../model/cues.ts';
import { WORK_FOLDER, exportFileName, inboxMessage, readInbox } from '../model/files.ts';
import {
  closerTake,
  fullDistanceKey,
  loadFullDistance,
  loadKeepDetailed,
  saveFullDistance,
  saveKeepDetailed,
  toggled,
  type FullDistance,
} from '../model/detail.ts';
import { fitBatches, fitImportMessage } from '../model/fits.ts';
import type { KeptProfile } from '../protocol.ts';
import {
  aircraftKey,
  autoRing,
  ringFor,
  ringLabel,
  savedRings,
  withRing,
  type Rings,
} from '../model/rings.ts';
import { savedLibrary } from '../model/saved.ts';
import { aircraftFromStatus, sizeFromStatus } from '../model/shape.ts';
import {
  currentViews,
  mergeViewMaps,
  savedViewMaps,
  takeForPlay,
  viewTake,
} from '../model/views.ts';
import type { KeyValueStore } from '../storage.ts';
import { DirectorView } from './DirectorView.tsx';
import { ExchangeView } from './ExchangeView.tsx';
import { LibraryBar } from './LibraryBar.tsx';
import { MeasureView, type MeasureResult } from './MeasureView.tsx';
import { Notice as NoticeLine } from './Notice.tsx';
import { NowPlaying } from './NowPlaying.tsx';
import type { SaveResult } from './ShareCode.tsx';
import { PackView } from './PackView.tsx';
import { SettingsView, type FolderList } from './SettingsView.tsx';
import { ShapeView } from './ShapeView.tsx';
import { StatusHeader } from './StatusHeader.tsx';
import { SequenceView } from './SequenceView.tsx';
import { SpotsView } from './SpotsView.tsx';
import { TakeList } from './TakeList.tsx';
import { ViewsView } from './ViewsView.tsx';
import { ActionIcon } from './Icons.tsx';

interface Props {
  readonly bridge: Bridge;
  /** Where the player's takes are kept between sessions. */
  readonly store: KeyValueStore;
  /** For new take ids (tests pass a fixed clock). */
  readonly now?: () => number;
}

const DEFAULT_HOLD_SEC = 6;
/** How long a notice that only says something went well stays (one with Undo stays until replaced). */
export const NOTICE_OK_MS = 6000;

interface Notice {
  readonly text: string;
  readonly tone: 'ok' | 'bad';
  readonly undo?: () => void;
}

type Screen =
  | { readonly kind: 'library' }
  | { readonly kind: 'shape'; readonly editing: LibraryEntry | null }
  | { readonly kind: 'settings' }
  | { readonly kind: 'measure' }
  | { readonly kind: 'views' }
  | { readonly kind: 'sequence'; readonly editing: LibraryEntry | null }
  | { readonly kind: 'exchange' }
  | { readonly kind: 'spots' }
  | { readonly kind: 'director' }
  | { readonly kind: 'pack' };

export function App({ bridge, store, now = Date.now }: Props) {
  const { status, silent } = useStatus(bridge);
  const saved = useMemo(() => savedLibrary(store), [store]);
  const savedRingList = useMemo(() => savedRings(store), [store]);
  const savedViews = useMemo(() => savedViewMaps(store), [store]);
  const [rings, setRings] = useState<Rings>({});
  const [keepDetailed, setKeepDetailed] = useState(true);
  const [fullDistance, setFullDistance] = useState<FullDistance>(new Set<string>());
  const savedCueList = useMemo(() => savedCues(store), [store]);
  const [cues, setCues] = useState<readonly Cue[]>([]);
  const [viewMaps, setViewMaps] = useState<readonly ViewMap[]>([]);
  const [entries, setEntries] = useState<readonly LibraryEntry[]>(BUILT_IN_ENTRIES);
  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState<Screen>({ kind: 'library' });
  const [onlyPlayable, setOnlyPlayable] = useState(true);
  const [holdSec, setHoldSec] = useState(DEFAULT_HOLD_SEC);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [sharingKey, setSharingKey] = useState<string | null>(null);
  /** The take whose Play was pressed, until the module answers. */
  const [startingId, setStartingId] = useState<string | null>(null);

  // A notice that only says something went well goes by itself; errors and Undo stay.
  useEffect(() => {
    if (notice?.tone !== 'ok' || notice.undo) return;
    const timer = setTimeout(() => {
      setNotice(null);
    }, NOTICE_OK_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notice]);

  // The sim's storage answers only once the page is attached: read the saved takes then (keeping
  // any added meanwhile), and never save before they are read, or the library would be emptied.
  useEffect(
    () =>
      store.onReady(() => {
        const stored = saved.load();
        setEntries((current) => {
          const keys = new Set(current.map((e) => e.key));
          return [...current, ...stored.filter((e) => !keys.has(e.key))];
        });
        // Any ring set before the store answered wins over the stored one.
        const storedRings = savedRingList.load();
        setRings((current) => ({ ...storedRings, ...current }));
        setKeepDetailed(loadKeepDetailed(store));
        setFullDistance(loadFullDistance(store));
        // Maps named before the store answered win over the stored ones.
        const storedViews = savedViews.load();
        setViewMaps((current) => mergeViewMaps(storedViews, current));
        const storedCues = savedCueList.load();
        setCues((current) => (current.length > 0 ? current : storedCues));
        setLoaded(true);
      }),
    [store, saved, savedRingList, savedViews, savedCueList],
  );
  useEffect(() => {
    if (loaded) saved.save(entries);
  }, [saved, entries, loaded]);
  useEffect(() => {
    if (loaded) savedRingList.save(rings);
  }, [savedRingList, rings, loaded]);
  useEffect(() => {
    if (loaded) savedViews.save(viewMaps);
  }, [savedViews, viewMaps, loaded]);
  useEffect(() => {
    if (loaded) savedCueList.save(cues);
  }, [savedCueList, cues, loaded]);

  // The LOD ring of the aircraft flown now: Shape warns past it, fixed cameras let go there, and
  // takes that go past it play closer in.
  const ringKey = aircraftKey(status);
  const wingspanM = status?.aircraft?.wingspanM;
  const ringM = ringFor(rings, ringKey, wingspanM);
  const setRing = (m: number | null): void => {
    if (ringKey !== null) setRings((current) => withRing(current, ringKey, m));
  };

  // Say why the last take ended, when it needs saying: once per ending (the module numbers them).
  const last = status?.last ?? null;
  const [seenEnd, setSeenEnd] = useState(last?.seq ?? 0);
  if (last && last.seq !== seenEnd) {
    setSeenEnd(last.seq);
    const text = endMessage(last.reason, last.message);
    setNotice(text === null ? null : { text, tone: 'bad' });
  }

  // Say which cue started or was skipped, once, and not what happened before the panel opened.
  const director = status?.director;
  const cueSeq = director ? (director.last?.seq ?? 0) : null;
  const [seenCue, setSeenCue] = useState<number | null>(cueSeq);
  if (cueSeq !== null && cueSeq !== seenCue) {
    setSeenCue(cueSeq);
    if (seenCue !== null && director?.last)
      setNotice({ text: cueMessage(director.last), tone: director.last.ok ? 'ok' : 'bad' });
  }
  const armed = director?.armed === true;
  const [wasArmed, setWasArmed] = useState(armed);
  if (director && armed !== wasArmed) {
    setWasArmed(armed);
    if (!armed && director.ended === 'flightEnded')
      setNotice({ text: 'Disarmed: the flight ended.', tone: 'ok' });
  }

  // The built-in takes are recipes: built for the aircraft flown now (its size and engines).
  const size = sizeFromStatus(status);
  const sizeKey = JSON.stringify(size);
  const built = useMemo(
    () => new Map(builtInTakes(size).map((t) => [t.id, t])),
    // `size` is read through its key: a new object with the same values changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sizeKey],
  );
  const listedEntries = useMemo(
    () =>
      entries.map((e) =>
        e.source === 'preset' ? { ...e, take: built.get(e.take.id) ?? e.take } : e,
      ),
    [entries, built],
  );
  // Shaped takes and sequences play as the player set them: Shape warns about the ring instead.
  const flown = aircraftFromStatus(status);
  const flownKey = JSON.stringify(flown);
  const closer = useMemo(
    () =>
      new Map(
        (keepDetailed ? listedEntries : []).flatMap((e) => {
          const take = e.shape || e.sequence ? null : closerTake(e.take, flown, ringM);
          return take ? [[e.key, take] as const] : [];
        }),
      ),
    // `flown` is read through its key, like `size` above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listedEntries, flownKey, ringM, keepDetailed],
  );
  const atFullDistance = (e: LibraryEntry): boolean =>
    fullDistance.has(fullDistanceKey(ringKey, e.key));
  const counts = useMemo(() => {
    const listed = entriesForAircraft(listedEntries, status);
    return {
      all: listed.length,
      playable: listed.filter((e) => availability(e.take, status).playable).length,
    };
  }, [listedEntries, status]);
  // The hold time only matters when a take listed holds its shots.
  const showHold = useMemo(
    () =>
      groupEntries(listedEntries, status, onlyPlayable).some((g) =>
        g.entries.some((e) => e.take.holds === true),
      ),
    [listedEntries, status, onlyPlayable],
  );

  const playTake = (take: Take): void => {
    setNotice(null);
    setStartingId(take.id);
    // Views with a role play this aircraft's view of it (its map), or a stand-in.
    const played = takeForPlay(take, status, viewMaps);
    void bridge.send({ op: 'play', take: played, holdSec, maxDistanceM: ringM }).then((reply) => {
      setStartingId(null);
      if (!reply.ok) setNotice({ text: reply.error ?? 'The take could not start.', tone: 'bad' });
    });
  };
  const stop = (): void => {
    void bridge.send({ op: 'stop' });
  };
  /** The take as its row plays it: closer in when it goes past the ring, unless told otherwise. */
  const listedTake = (e: LibraryEntry): Take =>
    (atFullDistance(e) ? undefined : closer.get(e.key)) ?? e.take;
  const arm = (): void => {
    setNotice(null);
    const command = armCommand(
      cues,
      entriesForAircraft(listedEntries, status),
      (e) => takeForPlay(listedTake(e), status, viewMaps),
      { holdSec, maxDistanceM: ringM },
    );
    void bridge.send(command).then((reply) => {
      if (!reply.ok)
        setNotice({ text: reply.error ?? 'The cues could not be armed.', tone: 'bad' });
    });
  };
  const disarm = (): void => {
    void bridge.send({ op: 'disarm' }).then((reply) => {
      if (!reply.ok) setNotice({ text: reply.error ?? 'Still armed: try again.', tone: 'bad' });
    });
  };
  const showMeasure = (take: Take): void => {
    setNotice(null);
    void bridge.send({ op: 'play', take, measure: true }).then((reply) => {
      if (!reply.ok) setNotice({ text: reply.error ?? 'The camera could not show.', tone: 'bad' });
    });
  };
  const aircraftName = ringKey === null ? null : ringLabel(ringKey);
  const named = currentViews(status, viewMaps);
  const viewsText = !status?.aircraft
    ? 'Waiting for the aircraft'
    : named.views.length === 0
      ? 'None named: takes stand in for them'
      : `${String(named.views.length)} named · ${named.builtIn ? 'built in' : 'yours'}`;
  const sendFit = (
    command: { op: 'fit'; lengthM: number; noseM: number } | { op: 'fit'; forget: true },
    done: string,
  ): Promise<MeasureResult> =>
    bridge
      .send(command)
      .then((reply) =>
        reply.ok
          ? { ok: true, text: done }
          : { ok: false, text: reply.error ?? 'The measurement could not be kept.' },
      );
  const imported = (takes: readonly Take[]): void => {
    setEntries((current) => mergeImported(current, takes));
    setOnlyPlayable(false);
  };
  /** Keeps shared measurements in the module, and says what that changes. */
  // One command per file's worth: the module takes that many at once.
  const keepFits = (profiles: readonly FitProfile[]): Promise<{ ok: boolean; text: string }> => {
    let kept = 0;
    let fitsNow = false;
    const sendBatch = (batches: readonly FitProfile[][]): Promise<string | null> => {
      const [batch, ...rest] = batches;
      if (!batch) return Promise.resolve(null);
      return bridge.send({ op: 'fit', profiles: batch }).then((reply) => {
        if (!reply.ok) return reply.error ?? 'The measurements could not be kept.';
        kept += batch.length;
        fitsNow = fitsNow || (reply.fitsNow ?? false);
        return sendBatch(rest);
      });
    };
    return sendBatch(fitBatches(profiles)).then((error) => {
      if (error === null) return { ok: true, text: fitImportMessage(profiles, fitsNow, ringKey) };
      return {
        ok: false,
        text:
          kept > 0
            ? `Kept ${String(kept)} of ${String(profiles.length)} aircraft measurements. ${error}`
            : error,
      };
    });
  };
  // Stable, so Settings lists the measurements once on opening, not on every status.
  const listProfiles = useCallback(
    (): Promise<readonly KeptProfile[] | { error: string }> =>
      bridge
        .send({ op: 'profiles' })
        .then((reply) =>
          reply.ok
            ? (reply.profiles ?? [])
            : { error: reply.error ?? 'The measurements could not be read.' },
        ),
    [bridge],
  );
  const forgetProfile = (profile: KeptProfile): Promise<{ ok: boolean; text: string }> =>
    bridge
      .send({
        op: 'fit',
        forget: true,
        eyepoint: profile.eyepoint,
        ...(profile.model === undefined ? {} : { model: profile.model }),
        ...(profile.title === undefined ? {} : { title: profile.title }),
      })
      .then((reply) =>
        reply.ok
          ? { ok: true, text: '' }
          : { ok: false, text: reply.error ?? 'The measurement could not be forgotten.' },
      );
  const saveFile = (doc: ShareableDocument): Promise<SaveResult> =>
    bridge
      .send({ op: 'export', file: exportFileName(doc), text: serializeDocument(doc) })
      .then((reply) =>
        reply.ok
          ? { ok: true, text: `Saved ${reply.file ?? 'the file'} in ${WORK_FOLDER}.` }
          : { ok: false, text: reply.error ?? 'The file could not be saved.' },
      );
  // Stable, so Settings reads the folder once on opening, not on every status.
  const listFolder = useCallback(
    (): Promise<FolderList | { error: string }> =>
      bridge
        .send({ op: 'folder' })
        .then((reply) =>
          reply.ok
            ? { inbox: reply.inbox ?? [], exports: reply.exports ?? [] }
            : { error: reply.error ?? 'The work folder could not be read.' },
        ),
    [bridge],
  );
  const importInbox = (): Promise<{ ok: boolean; text: string }> =>
    bridge.send({ op: 'inbox' }).then((reply) => {
      if (!reply.ok) return { ok: false, text: reply.error ?? 'The Inbox could not be read.' };
      const result = readInbox(reply.files ?? [], reply.skipped ?? []);
      if (result.takes.length > 0) imported(result.takes);
      if (result.viewMaps.length > 0)
        setViewMaps((current) => mergeViewMaps(current, result.viewMaps));
      const model = status?.aircraft?.model;
      if (result.profiles.length === 0) return inboxMessage(result, model);
      return keepFits(result.profiles).then((fits) => inboxMessage(result, model, fits));
    });
  const remove = (removed: LibraryEntry): void => {
    const at = entries.findIndex((e) => e.key === removed.key);
    if (sharingKey === removed.key) setSharingKey(null);
    setEntries((current) => current.filter((e) => e.key !== removed.key));
    setNotice({
      text: `Removed “${removed.take.title}”.`,
      tone: 'ok',
      undo: () => {
        setEntries((current) => {
          if (current.some((e) => e.key === removed.key)) return current;
          const next = [...current];
          next.splice(Math.max(0, Math.min(at, next.length)), 0, removed);
          return next;
        });
        setNotice(null);
      },
    });
  };
  const saveShaped = (take: Take, shape?: ShapeRecipe, sequence?: SequenceRecipe): void => {
    setEntries((current) => upsertEntry(current, entry('mine', take, shape, sequence)));
    setScreen({ kind: 'library' });
    const fitsNow = availability(take, status);
    // Show every take, so the new one is in the list even when it cannot play right now.
    if (!fitsNow.playable) setOnlyPlayable(false);
    setNotice({
      text: fitsNow.playable
        ? `Saved “${take.title}”.`
        : `Saved “${take.title}”. ${fitsNow.reason}`,
      tone: 'ok',
    });
  };

  const goTo = (next: Screen): void => {
    setNotice(null);
    setSharingKey(null);
    setScreen(next);
  };
  const noticeSlot = notice && (
    <NoticeLine
      text={notice.text}
      tone={notice.tone}
      undo={notice.undo}
      onDismiss={() => {
        setNotice(null);
      }}
    />
  );
  const lost = silent || (status !== null && !status.sim.connected);
  // At the bottom, near the hand: when a take starts, the list above it doesn't move.
  const nowPlaying = status?.playing && (
    <NowPlaying playing={status.playing} lost={lost} onStop={stop} />
  );

  return (
    <div class="sd-root">
      <StatusHeader status={status} silent={silent} onDisarm={disarm} />
      {screen.kind === 'exchange' ? (
        <ExchangeView
          onImport={imported}
          onImportFit={(fit) => keepFits(fit.aircraft)}
          onImportViews={(file) => {
            setViewMaps((current) => mergeViewMaps(current, file.aircraft));
          }}
          onInbox={importInbox}
          onList={listFolder}
          model={status?.aircraft?.model}
          onPack={() => {
            setScreen({ kind: 'pack' });
          }}
          onClose={() => {
            setScreen({ kind: 'library' });
          }}
        />
      ) : screen.kind === 'spots' ? (
        <SpotsView
          bridge={bridge}
          status={silent ? null : status}
          ringM={ringM}
          startingId={startingId}
          onPlay={playTake}
          onClose={() => {
            goTo({ kind: 'library' });
          }}
        />
      ) : screen.kind === 'director' ? (
        <DirectorView
          status={silent ? null : status}
          entries={entriesForAircraft(listedEntries, status)}
          cues={cues}
          holdSec={holdSec}
          onCues={setCues}
          onArm={arm}
          onClose={() => {
            goTo({ kind: 'library' });
          }}
        />
      ) : screen.kind === 'pack' ? (
        <PackView
          entries={entries.filter((e) => e.source !== 'preset')}
          onSave={saveFile}
          onClose={() => {
            setScreen({ kind: 'exchange' });
          }}
        />
      ) : screen.kind === 'measure' ? (
        <MeasureView
          status={status}
          aircraft={aircraftName}
          onShow={showMeasure}
          onStop={stop}
          onSave={(fit) =>
            sendFit(
              { op: 'fit', ...fit },
              `Saved. Takes now fit the ${aircraftName ?? 'aircraft'} as measured.`,
            )
          }
          onForget={() =>
            sendFit({ op: 'fit', forget: true }, 'Forgotten. Takes fit the estimate again.')
          }
          onClose={() => {
            setScreen({ kind: 'settings' });
          }}
        />
      ) : screen.kind === 'sequence' ? (
        <SequenceView
          status={status}
          entries={listedEntries}
          maps={viewMaps}
          holdSec={holdSec}
          editing={screen.editing}
          onPreview={playTake}
          onSave={(take, sequence) => {
            saveShaped(take, undefined, sequence);
          }}
          onClose={() => {
            setScreen({ kind: 'library' });
          }}
          now={now}
        />
      ) : screen.kind === 'views' ? (
        <ViewsView
          status={status}
          aircraftKey={ringKey}
          maps={viewMaps}
          onMaps={setViewMaps}
          onShow={(view, name) => {
            playTake(viewTake(view, name));
          }}
          onStop={stop}
          onSave={saveFile}
          onClose={() => {
            setScreen({ kind: 'settings' });
          }}
        />
      ) : screen.kind === 'settings' ? (
        <SettingsView
          onList={listFolder}
          onInbox={importInbox}
          rings={rings}
          ringKey={ringKey}
          onRing={(key, m) => {
            setRings((current) => withRing(current, key, m));
          }}
          keepDetailed={keepDetailed}
          onKeepDetailed={(on) => {
            setKeepDetailed(on);
            saveKeepDetailed(store, on);
          }}
          aircraft={status?.aircraft ?? null}
          onProfiles={listProfiles}
          onForgetProfile={forgetProfile}
          onKeepProfiles={keepFits}
          onSave={saveFile}
          onMeasure={() => {
            setScreen({ kind: 'measure' });
          }}
          onViews={() => {
            setScreen({ kind: 'views' });
          }}
          viewsText={viewsText}
          module={silent ? undefined : status?.module}
          onClose={() => {
            setScreen({ kind: 'library' });
          }}
        />
      ) : screen.kind === 'shape' ? (
        <ShapeView
          status={status}
          editing={screen.editing}
          ringM={ringM}
          autoRingM={autoRing(wingspanM)}
          ringFor={ringKey === null ? null : ringLabel(ringKey)}
          onRing={setRing}
          onPreview={playTake}
          onSave={saveShaped}
          onClose={() => {
            setScreen({ kind: 'library' });
          }}
          onSequence={() => {
            goTo({ kind: 'sequence', editing: null });
          }}
          now={now}
        />
      ) : (
        <>
          <LibraryBar
            onlyPlayable={onlyPlayable}
            counts={counts}
            holdSec={holdSec}
            showHold={showHold}
            onOnlyPlayable={setOnlyPlayable}
            onHold={setHoldSec}
          />
          <div class="sd-library-tools">
            <button
              type="button"
              class="sd-btn sd-btn--secondary"
              title="Cameras beside the runways"
              onClick={() => {
                goTo({ kind: 'spots' });
              }}
            >
              <ActionIcon kind="runway" />
              Airport spots
            </button>
            <button
              type="button"
              class="sd-btn sd-btn--secondary"
              title="Takes that start by themselves"
              onClick={() => {
                goTo({ kind: 'director' });
              }}
            >
              <ActionIcon kind="director" />
              Director
            </button>
          </div>
          <TakeList
            entries={listedEntries}
            status={status}
            onlyPlayable={onlyPlayable}
            holdSec={holdSec}
            sharingKey={sharingKey}
            startingId={startingId}
            distanceOf={(e) => (closer.has(e.key) ? (atFullDistance(e) ? 'full' : 'closer') : null)}
            onDistance={(e) => {
              const next = toggled(fullDistance, fullDistanceKey(ringKey, e.key));
              setFullDistance(next);
              saveFullDistance(store, next);
            }}
            onShare={(e) => {
              setSharingKey(e ? e.key : null);
            }}
            onPlay={(e) => {
              playTake(listedTake(e));
            }}
            onEdit={(e) => {
              goTo(e.sequence ? { kind: 'sequence', editing: e } : { kind: 'shape', editing: e });
            }}
            onRemove={remove}
            onSave={saveFile}
            onShowAll={() => {
              setOnlyPlayable(false);
            }}
          />
        </>
      )}
      {/* Notices and the take playing sit above the page's own buttons, so nothing above them moves. */}
      {screen.kind === 'library' && noticeSlot}
      {screen.kind === 'library' && nowPlaying}
      {screen.kind === 'library' && (
        <div class="sd-library-actions">
          <button
            type="button"
            class="sd-btn sd-btn--primary sd-shape-open"
            onClick={() => {
              goTo({ kind: 'shape', editing: null });
            }}
          >
            <ActionIcon kind="shape" />
            Shape a take
          </button>

          <button
            type="button"
            class="sd-btn sd-btn--secondary sd-settings-open"
            aria-label="Import and share"
            onClick={() => {
              goTo({ kind: 'exchange' });
            }}
          >
            <ActionIcon kind="import" />
            Import
          </button>
          <button
            type="button"
            class="sd-btn sd-btn--secondary sd-settings-open"
            onClick={() => {
              goTo({ kind: 'settings' });
            }}
          >
            <ActionIcon kind="settings" />
            Settings
          </button>
        </div>
      )}
      {screen.kind !== 'library' && noticeSlot}
      {screen.kind !== 'library' && nowPlaying}
    </div>
  );
}
