import {
  GROUP_LABELS,
  availability,
  fitLabel,
  groupEntries,
  takeLength,
  type LibraryEntry,
} from '../model/library.ts';
import type { Status } from '../protocol.ts';
import { TakeRow } from './TakeRow.tsx';

interface Props {
  readonly entries: readonly LibraryEntry[];
  readonly status: Status | null;
  readonly onlyPlayable: boolean;
  readonly holdSec: number;
  readonly onPlay: (entry: LibraryEntry) => void;
  readonly onEdit: (entry: LibraryEntry) => void;
  readonly onRemove: (entry: LibraryEntry) => void;
}

/** The library, grouped by where each take works. */
export function TakeList({
  entries,
  status,
  onlyPlayable,
  holdSec,
  onPlay,
  onEdit,
  onRemove,
}: Props) {
  const groups = groupEntries(entries, status, onlyPlayable);
  if (groups.length === 0) {
    return (
      <p class="sd-empty">
        {onlyPlayable
          ? 'Nothing fits what the aircraft is doing right now. Show all takes to see why.'
          : 'No takes yet.'}
      </p>
    );
  }
  const playingId = status?.playing?.takeId;
  return (
    <div class="sd-list">
      {groups.map(({ group, entries: inGroup }) => (
        <section key={group} class="sd-group" aria-label={GROUP_LABELS[group]}>
          <h2 class="sd-group-title">{GROUP_LABELS[group]}</h2>
          <ul class="sd-takes">
            {inGroup.map((e) => (
              <TakeRow
                key={e.key}
                entry={e}
                availability={availability(e.take, status)}
                length={takeLength(e.take, holdSec)}
                fit={fitLabel(e.take, status)}
                active={playingId === e.take.id}
                onPlay={onPlay}
                onEdit={onEdit}
                onRemove={onRemove}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
