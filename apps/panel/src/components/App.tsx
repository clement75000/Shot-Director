import { PRESETS, type Take } from '@shot-director/take-format';
import { useMemo, useState } from 'preact/hooks';
import type { Bridge } from '../bridge.ts';
import { useStatus } from '../hooks/use-status.ts';
import {
  availability,
  endMessage,
  entriesForAircraft,
  entry,
  mergeImported,
  type LibraryEntry,
} from '../model/library.ts';
import { ImportCode } from './ImportCode.tsx';
import { LibraryBar } from './LibraryBar.tsx';
import { NowPlaying } from './NowPlaying.tsx';
import { StatusHeader } from './StatusHeader.tsx';
import { TakeList } from './TakeList.tsx';

interface Props {
  readonly bridge: Bridge;
}

const PRESET_ENTRIES = PRESETS.map((t) => entry('preset', t));
const DEFAULT_HOLD_SEC = 6;

export function App({ bridge }: Props) {
  const { status, silent } = useStatus(bridge);
  const [entries, setEntries] = useState<readonly LibraryEntry[]>(PRESET_ENTRIES);
  const [onlyPlayable, setOnlyPlayable] = useState(true);
  const [holdSec, setHoldSec] = useState(DEFAULT_HOLD_SEC);
  const [notice, setNotice] = useState<string | null>(null);

  // Say why the last take ended, when it needs saying: once per ending (the module numbers them).
  const last = status?.last ?? null;
  const [seenEnd, setSeenEnd] = useState(last?.seq ?? 0);
  if (last && last.seq !== seenEnd) {
    setSeenEnd(last.seq);
    setNotice(endMessage(last.reason, last.message));
  }

  const counts = useMemo(() => {
    const listed = entriesForAircraft(entries, status);
    return {
      all: listed.length,
      playable: listed.filter((e) => availability(e.take, status).playable).length,
    };
  }, [entries, status]);

  const play = (e: LibraryEntry): void => {
    setNotice(null);
    void bridge.send({ op: 'play', take: e.take, holdSec }).then((reply) => {
      if (!reply.ok) setNotice(reply.error ?? 'The take could not start.');
    });
  };
  const stop = (): void => {
    void bridge.send({ op: 'stop' });
  };
  const imported = (takes: readonly Take[]): void => {
    setEntries((current) => mergeImported(current, takes));
    setOnlyPlayable(false);
  };

  return (
    <div class="sd-root">
      <StatusHeader status={status} silent={silent} />
      {status?.playing && <NowPlaying playing={status.playing} onStop={stop} />}
      {notice && (
        <p class="sd-note sd-note--bad" role="alert">
          {notice}
        </p>
      )}
      <LibraryBar
        onlyPlayable={onlyPlayable}
        counts={counts}
        holdSec={holdSec}
        onOnlyPlayable={setOnlyPlayable}
        onHold={setHoldSec}
      />
      <TakeList
        entries={entries}
        status={status}
        onlyPlayable={onlyPlayable}
        holdSec={holdSec}
        onPlay={play}
      />
      <ImportCode onImport={imported} model={status?.aircraft?.model} />
    </div>
  );
}
