import type { ShareableDocument } from '@shot-director/take-format';
import { Fragment } from 'preact';
import {
  GROUP_LABELS,
  availability,
  emptyReason,
  fitLabel,
  groupEntries,
  takeLength,
  type EmptyReason,
  type LibraryEntry,
} from '../model/library.ts';
import type { Status } from '../protocol.ts';
import { ShareCode, type SaveResult } from './ShareCode.tsx';
import { TakeRow, type TakeDistance } from './TakeRow.tsx';
import { GroupIcon } from './Icons.tsx';

interface Props {
  readonly entries: readonly LibraryEntry[];
  readonly status: Status | null;
  readonly onlyPlayable: boolean;
  readonly holdSec: number;
  /** The take whose share code is shown, by its library key. */
  readonly sharingKey: string | null;
  /** The take whose Play was pressed, until the module answers. */
  readonly startingId: string | null;
  /** How far out a take plays when it goes past the ring; `null` when it stays inside. */
  readonly distanceOf: (entry: LibraryEntry) => TakeDistance | null;
  /** Switches a take between closer and its full distance. */
  readonly onDistance: (entry: LibraryEntry) => void;
  readonly onPlay: (entry: LibraryEntry) => void;
  readonly onEdit: (entry: LibraryEntry) => void;
  readonly onRemove: (entry: LibraryEntry) => void;
  readonly onShare: (entry: LibraryEntry | null) => void;
  readonly onSave: (doc: ShareableDocument) => Promise<SaveResult>;
  /** Switches to "All", from the empty "Fits now". */
  readonly onShowAll: () => void;
}

/** Why "Fits now" is empty, in the player's words. */
const EMPTY_TEXT: Readonly<Record<Exclude<EmptyReason, 'no-takes'>, string>> = {
  'no-sim': 'Waiting for the simulator. Takes fit what the aircraft is doing once a flight loads.',
  'no-flight': 'Load a flight: Fits now lists the takes that suit what the aircraft is doing.',
  'nothing-fits':
    "Nothing fits what the aircraft is doing right now. All takes says why each one can't play.",
};

/** The library, grouped by where each take works. */
export function TakeList({
  entries,
  status,
  onlyPlayable,
  holdSec,
  sharingKey,
  startingId,
  distanceOf,
  onDistance,
  onPlay,
  onEdit,
  onRemove,
  onShare,
  onSave,
  onShowAll,
}: Props) {
  const groups = groupEntries(entries, status, onlyPlayable);
  if (groups.length === 0) {
    const reason = emptyReason(status, onlyPlayable);
    if (reason === 'no-takes') {
      return (
        <p class="sd-empty">No takes for this aircraft yet. Shape one, or import a share code.</p>
      );
    }
    return (
      <div class="sd-empty">
        <p class="sd-empty-text">{EMPTY_TEXT[reason]}</p>
        <button type="button" class="sd-btn sd-btn--secondary" onClick={onShowAll}>
          Show all takes
        </button>
      </div>
    );
  }
  const playingId = status?.playing?.takeId;
  return (
    <div class="sd-list">
      {groups.map(({ group, entries: inGroup }) => (
        <section key={group} class="sd-group" aria-label={GROUP_LABELS[group]}>
          <h2 class="sd-group-title">
            <GroupIcon group={group} />
            {GROUP_LABELS[group]}
          </h2>
          <ul class="sd-takes">
            {inGroup.map((e) => (
              <Fragment key={e.key}>
                <TakeRow
                  entry={e}
                  availability={availability(e.take, status)}
                  length={takeLength(e.take, holdSec)}
                  fit={fitLabel(e.take, status)}
                  distance={distanceOf(e)}
                  onDistance={onDistance}
                  active={playingId === e.take.id}
                  starting={startingId === e.take.id}
                  sharing={sharingKey === e.key}
                  onPlay={onPlay}
                  onEdit={onEdit}
                  onRemove={onRemove}
                  onShare={(shared) => {
                    onShare(sharingKey === shared.key ? null : shared);
                  }}
                />
                {sharingKey === e.key && (
                  <li class="sd-take-share">
                    <ShareCode
                      doc={e.take}
                      onClose={() => {
                        onShare(null);
                      }}
                      onSave={onSave}
                    />
                  </li>
                )}
              </Fragment>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
