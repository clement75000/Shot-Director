import { CutMark } from './Icons.tsx';
import { removable, shareable, type Availability, type LibraryEntry } from '../model/library.ts';

interface Props {
  readonly entry: LibraryEntry;
  readonly availability: Availability;
  readonly length: string;
  readonly fit: string | null;
  readonly active: boolean;
  /** Play was pressed and the module has not answered yet. */
  readonly starting: boolean;
  /** Its share code is shown under it. */
  readonly sharing: boolean;
  readonly onPlay: (entry: LibraryEntry) => void;
  readonly onEdit: (entry: LibraryEntry) => void;
  readonly onRemove: (entry: LibraryEntry) => void;
  readonly onShare: (entry: LibraryEntry) => void;
}

const CHIPS: Readonly<Record<LibraryEntry['source'], string | null>> = {
  preset: null,
  imported: 'Imported',
  mine: 'Yours',
};

/**
 * One take: a big play button, its title and length, and why it can't play now. Under the text, a
 * line says where the take came from and holds its actions: the player's own takes can be opened
 * in Shape again, theirs and imported ones shared and removed.
 */
export function TakeRow({
  entry,
  availability,
  length,
  fit,
  active,
  starting,
  sharing,
  onPlay,
  onEdit,
  onRemove,
  onShare,
}: Props) {
  const { take } = entry;
  const chip = CHIPS[entry.source];
  const reasonId = `sd-reason-${entry.key.replace(/[^a-z0-9-]/gi, '-')}`;
  const canShare = shareable(entry);
  const canRemove = removable(entry);
  // Shaped takes open in Shape again, sequences in Sequence.
  const canEdit = entry.shape !== undefined || entry.sequence !== undefined;
  const hasFoot = chip !== null || canEdit || canShare || canRemove;
  return (
    <li
      class={`sd-take${active ? ' sd-take--active' : ''}${availability.playable ? '' : ' sd-take--off'}`}
    >
      <button
        type="button"
        class={`sd-btn sd-btn--play${starting ? ' sd-btn--busy' : ''}`}
        disabled={!availability.playable || starting}
        aria-busy={starting}
        aria-label={`Play ${take.title}`}
        aria-describedby={availability.playable ? undefined : reasonId}
        onClick={() => {
          onPlay(entry);
        }}
      >
        {starting ? (
          <span class="sd-busy-dots" aria-hidden="true">
            …
          </span>
        ) : (
          <span class="sd-icon-play" aria-hidden="true" />
        )}
      </button>
      <div class="sd-take-text">
        {/* Title, then badges and the length at the right edge: the same place on every row. */}
        <div class="sd-take-head">
          <span class="sd-take-title">{take.title}</span>
          {active && <span class="sd-chip sd-chip--on">Playing</span>}
          {fit && (
            <span class="sd-chip" title="Scaled to this aircraft">
              <span class="sd-visually-hidden">Scaled to this aircraft: </span>
              {fit}
            </span>
          )}
          <span class="sd-take-length">
            {take.holds === true && (
              <span class="sd-take-cut" title="Length set by Cut">
                <CutMark />
                <span class="sd-visually-hidden">Length set by Cut: </span>
              </span>
            )}
            {length}
          </span>
        </div>
        {availability.playable ? (
          take.description && <span class="sd-muted sd-take-desc">{take.description}</span>
        ) : (
          <span class="sd-take-reason" id={reasonId}>
            {availability.reason}
          </span>
        )}
        {hasFoot && (
          <div class="sd-take-foot">
            {chip && <span class="sd-chip">{chip}</span>}
            <span class="sd-take-actions">
              {canEdit && (
                <button
                  type="button"
                  class="sd-btn sd-btn--row sd-btn--icon"
                  aria-label={`Edit ${take.title}`}
                  onClick={() => {
                    onEdit(entry);
                  }}
                >
                  <span class="sd-icon-edit" aria-hidden="true" />
                </button>
              )}
              {canShare && (
                <button
                  type="button"
                  class={`sd-btn sd-btn--row sd-btn--icon${sharing ? ' sd-btn--row-on' : ''}`}
                  aria-label={`Share ${take.title}`}
                  aria-expanded={sharing}
                  onClick={() => {
                    onShare(entry);
                  }}
                >
                  <span class="sd-icon-share" aria-hidden="true">
                    <span class="sd-icon-share-dot sd-icon-share-dot--from" />
                    <span class="sd-icon-share-dot sd-icon-share-dot--up" />
                    <span class="sd-icon-share-dot sd-icon-share-dot--down" />
                  </span>
                </button>
              )}
              {canRemove && (
                // Kept apart from the routine actions: removing is the one that loses something.
                <button
                  type="button"
                  class="sd-btn sd-btn--row sd-btn--icon sd-btn--remove"
                  aria-label={`Remove ${take.title}`}
                  onClick={() => {
                    onRemove(entry);
                  }}
                >
                  <span class="sd-icon-remove" aria-hidden="true" />
                </button>
              )}
            </span>
          </div>
        )}
      </div>
    </li>
  );
}
