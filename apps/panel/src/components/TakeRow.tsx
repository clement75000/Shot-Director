import type { Availability, LibraryEntry } from '../model/library.ts';

interface Props {
  readonly entry: LibraryEntry;
  readonly availability: Availability;
  readonly length: string;
  readonly fit: string | null;
  readonly active: boolean;
  readonly onPlay: (entry: LibraryEntry) => void;
}

/** One take: a big play button, its title and length, and why it can't play now. */
export function TakeRow({ entry, availability, length, fit, active, onPlay }: Props) {
  const { take } = entry;
  const reasonId = `sd-reason-${entry.key.replace(/[^a-z0-9-]/gi, '-')}`;
  return (
    <li
      class={`sd-take${active ? ' sd-take--active' : ''}${availability.playable ? '' : ' sd-take--off'}`}
    >
      <button
        type="button"
        class="sd-btn sd-btn--play"
        disabled={!availability.playable}
        aria-label={`Play ${take.title}`}
        aria-describedby={availability.playable ? undefined : reasonId}
        onClick={() => {
          onPlay(entry);
        }}
      >
        <span class="sd-icon-play" aria-hidden="true" />
      </button>
      <div class="sd-take-text">
        <div class="sd-take-head">
          <span class="sd-take-title">{take.title}</span>
          {entry.source === 'imported' && <span class="sd-chip">Imported</span>}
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
    </li>
  );
}
