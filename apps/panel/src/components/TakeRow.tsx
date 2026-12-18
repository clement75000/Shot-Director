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
 * One take: a big play button, its title and length, and why it can't play now. The player's own
 * takes can be opened in Shape again, theirs and imported ones shared and removed.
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
  const chip = entry.pack ?? CHIPS[entry.source];
  const reasonId = `sd-reason-${entry.key.replace(/[^a-z0-9-]/gi, '-')}`;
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
        <div class="sd-take-head">
          <span class="sd-take-title">{take.title}</span>
          {chip && <span class="sd-chip">{chip}</span>}
          {fit && (
            <span class="sd-chip" title="Scaled to this aircraft">
              {fit}
            </span>
          )}
          <span class="sd-take-length">{length}</span>
        </div>
        {availability.playable ? (
          take.description && <span class="sd-muted sd-take-desc">{take.description}</span>
        ) : (
          <span class="sd-take-reason" id={reasonId}>
            {availability.reason}
          </span>
        )}
      </div>
      {entry.shape && (
        <button
          type="button"
          class="sd-btn sd-btn--row"
          aria-label={`Edit ${take.title}`}
          onClick={() => {
            onEdit(entry);
          }}
        >
          Edit
        </button>
      )}
      {shareable(entry) && (
        <button
          type="button"
          class={`sd-btn sd-btn--row${sharing ? ' sd-btn--row-on' : ''}`}
          aria-label={`Share ${take.title}`}
          aria-expanded={sharing}
          onClick={() => {
            onShare(entry);
          }}
        >
          Share
        </button>
      )}
      {removable(entry) && (
        <button
          type="button"
          class="sd-btn sd-btn--row"
          aria-label={`Remove ${take.title}`}
          onClick={() => {
            onRemove(entry);
          }}
        >
          <span class="sd-icon-remove" aria-hidden="true" />
        </button>
      )}
    </li>
  );
}
