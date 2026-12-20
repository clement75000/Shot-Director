import { LIMITS, type ShareableDocument } from '@shot-director/take-format';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LibraryEntry } from '../model/library.ts';
import { DEFAULT_LICENCE, PACK_LICENCES, makePack } from '../model/pack.ts';
import { setSimInputFocus } from '../sim-input.ts';
import { ScreenHeader } from './ScreenHeader.tsx';
import { ShareCode, type SaveResult } from './ShareCode.tsx';
import { ActionIcon, LicenceIcon, type LicenceIconKind } from './Icons.tsx';

interface Props {
  /** The player's and imported takes: the presets are in every library, so they aren't packed. */
  readonly entries: readonly LibraryEntry[];
  readonly onSave: (doc: ShareableDocument) => Promise<SaveResult>;
  readonly onClose: () => void;
}

const TITLE_ID = 'sd-pack-title';
const AUTHOR_ID = 'sd-pack-author';

/** The icon of a licence choice: credit, share alike, no conditions, all rights reserved. */
function licenceIcon(id: string | null): LicenceIconKind {
  switch (id) {
    case 'CC-BY-SA-4.0':
      return 'shareAlike';
    case 'CC0-1.0':
      return 'open';
    case null:
      return 'reserved';
    default:
      return 'credit';
  }
}

/**
 * Make a pack (docs/ux-flows.md, "Share"): pick takes, give a title, an author and a licence, then
 * copy the pack's share code or save it as an .sdpack file in Exports.
 */
export function PackView({ entries, onSave, onClose }: Props) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [license, setLicense] = useState<string | null>(DEFAULT_LICENCE);

  // Fields that go away while focused never send blur: give the keys back to the simulator.
  useEffect(
    () => () => {
      setSimInputFocus(TITLE_ID, false);
      setSimInputFocus(AUTHOR_ID, false);
    },
    [],
  );

  const takes = useMemo(
    () => entries.filter((e) => picked.has(e.key)).map((e) => e.take),
    [entries, picked],
  );
  const made = useMemo(
    () => makePack(takes, { title, author, license }),
    [takes, title, author, license],
  );

  const toggle = (key: string): void => {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const allPicked = entries.length > 0 && entries.every((e) => picked.has(e.key));

  const field = (id: string) => ({
    onFocus: () => {
      setSimInputFocus(id, true);
    },
    onBlur: () => {
      setSimInputFocus(id, false);
    },
  });

  return (
    <section class="sd-shape sd-pack" aria-label="Make a pack">
      <ScreenHeader title="Make a pack" onBack={onClose} backLabel="Back" />
      <div class="sd-shape-body">
        {entries.length === 0 ? (
          <p class="sd-muted">
            A pack holds your own and imported takes, and you have none yet: shape a take or import
            one first. The built-in takes are in everyone’s library already.
          </p>
        ) : (
          <>
            <div class="sd-pack-head">
              <span class="sd-label">
                Takes · {takes.length} of {entries.length}
              </span>
              <button
                type="button"
                class="sd-btn sd-btn--secondary"
                onClick={() => {
                  setPicked(allPicked ? new Set() : new Set(entries.map((e) => e.key)));
                }}
              >
                <ActionIcon kind={allPicked ? 'pickNone' : 'pickAll'} />
                {allPicked ? 'Pick none' : 'Pick all'}
              </button>
            </div>
            <ul class="sd-pack-takes" aria-label="Takes to pack">
              {entries.map((e) => (
                <li key={e.key}>
                  <button
                    type="button"
                    class={`sd-pack-take${picked.has(e.key) ? ' sd-pack-take--on' : ''}`}
                    aria-pressed={picked.has(e.key)}
                    onClick={() => {
                      toggle(e.key);
                    }}
                  >
                    <span class="sd-pack-check" aria-hidden="true">
                      {picked.has(e.key) ? '✓' : ''}
                    </span>
                    {e.take.title}
                  </button>
                </li>
              ))}
            </ul>

            <label class="sd-label sd-pack-field" htmlFor={TITLE_ID}>
              Pack title
            </label>
            <input
              id={TITLE_ID}
              class="sd-input sd-pack-input"
              type="text"
              maxLength={LIMITS.titleLength}
              autocomplete="off"
              value={title}
              onInput={(e) => {
                setTitle(e.currentTarget.value);
              }}
              {...field(TITLE_ID)}
            />
            <label class="sd-label sd-pack-field" htmlFor={AUTHOR_ID}>
              Author (optional)
            </label>
            <input
              id={AUTHOR_ID}
              class="sd-input sd-pack-input"
              type="text"
              maxLength={LIMITS.titleLength}
              autocomplete="off"
              value={author}
              onInput={(e) => {
                setAuthor(e.currentTarget.value);
              }}
              {...field(AUTHOR_ID)}
            />
            <span class="sd-label sd-pack-field" id="sd-pack-licence">
              Others may reuse the takes
            </span>
            <div class="sd-licences" role="group" aria-labelledby="sd-pack-licence">
              {PACK_LICENCES.map((l) => (
                <button
                  key={l.label}
                  type="button"
                  class={`sd-template sd-licence${license === l.id ? ' sd-template--on' : ''}`}
                  aria-pressed={license === l.id}
                  title={l.id ?? undefined}
                  onClick={() => {
                    setLicense(l.id);
                  }}
                >
                  <LicenceIcon kind={licenceIcon(l.id)} />
                  <span class="sd-licence-label">{l.label}</span>
                </button>
              ))}
            </div>

            {made.ok ? (
              <ShareCode doc={made.pack} onSave={onSave} />
            ) : (
              <p class="sd-note" role="status">
                {made.reason}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
