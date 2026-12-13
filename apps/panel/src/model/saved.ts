import { isTemplateId, parseDocumentValue } from '@shot-director/take-format';
import * as z from 'zod/mini';
import type { KeyValueStore } from '../storage.ts';
import { entry, removable, type LibraryEntry, type ShapeRecipe } from './library.ts';

/**
 * The player's own takes and the imported ones, kept between sessions. Each take has its own key
 * (so one bad or oversized value loses one take, not the library), and an index lists them in
 * order. Takes are read back through the file format's parser, so a take saved by an older
 * Shot Director is migrated like a file would be.
 */
export const INDEX_KEY = 'SHOT_DIRECTOR_LIBRARY';
export const ENTRY_PREFIX = 'SHOT_DIRECTOR_TAKE:';
const STORED_VERSION = 1;

const indexSchema = z.object({ v: z.number(), keys: z.array(z.string()) });

const storedSchema = z.object({
  source: z.enum(['imported', 'mine']),
  take: z.unknown(),
  shape: z.optional(
    z.object({
      template: z.string(),
      side: z.enum(['left', 'right']),
      sliders: z.record(z.string(), z.number()),
    }),
  ),
});

function parseJson(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function readEntry(text: string | null): LibraryEntry | null {
  const stored = storedSchema.safeParse(parseJson(text));
  if (!stored.success) return null;
  const doc = parseDocumentValue(stored.data.take);
  if (!doc.ok || doc.value.kind !== 'take') return null;
  const { shape } = stored.data;
  const template = shape?.template ?? '';
  const recipe: ShapeRecipe | undefined =
    shape && isTemplateId(template)
      ? { template, values: { side: shape.side, sliders: shape.sliders } }
      : undefined;
  return entry(stored.data.source, doc.value.take, recipe);
}

function writeEntry(e: LibraryEntry): string {
  return JSON.stringify({
    source: e.source,
    take: e.take,
    ...(e.shape
      ? {
          shape: {
            template: e.shape.template,
            side: e.shape.values.side,
            sliders: e.shape.values.sliders,
          },
        }
      : {}),
  });
}

export interface SavedLibrary {
  /** The saved takes, in order; those that no longer read are skipped. */
  load(): LibraryEntry[];
  /** Saves the library's own takes (presets are not saved), writing only what changed. */
  save(entries: readonly LibraryEntry[]): void;
}

export function savedLibrary(store: KeyValueStore): SavedLibrary {
  /** What the store holds now, by entry key, as written. */
  const written = new Map<string, string>();
  let index = '';

  return {
    load() {
      const parsed = indexSchema.safeParse(parseJson(store.get(INDEX_KEY)));
      index = store.get(INDEX_KEY) ?? '';
      if (!parsed.success) return [];
      const loaded: LibraryEntry[] = [];
      for (const key of parsed.data.keys) {
        const e = readEntry(store.get(ENTRY_PREFIX + key));
        if (e) {
          // As it would be written now (the parser may order or migrate it): unchanged takes are
          // then not written again.
          written.set(e.key, writeEntry(e));
          loaded.push(e);
        }
      }
      return loaded;
    },
    save(entries) {
      const own = entries.filter(removable);
      const keys = new Set(own.map((e) => e.key));
      for (const e of own) {
        const text = writeEntry(e);
        if (written.get(e.key) === text) continue;
        store.set(ENTRY_PREFIX + e.key, text);
        written.set(e.key, text);
      }
      for (const key of [...written.keys()]) {
        if (keys.has(key)) continue;
        store.remove(ENTRY_PREFIX + key);
        written.delete(key);
      }
      const next = JSON.stringify({ v: STORED_VERSION, keys: own.map((e) => e.key) });
      if (next !== index) {
        store.set(INDEX_KEY, next);
        index = next;
      }
    },
  };
}
