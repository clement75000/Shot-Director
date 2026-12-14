import * as z from 'zod/mini';
import {
  FORMAT_VERSION,
  PACK_FORMAT,
  TAKE_FORMAT,
  packSchema,
  takeSchema,
  type Pack,
  type Take,
} from './schema.ts';

/**
 * Reading take and pack files: the one boundary where outside JSON becomes a `Take`. Older
 * versions are migrated here, step by step, before validation; a file from a newer version than
 * this build is refused with a clear message instead of being half-read.
 */
export type ShotDirectorDocument =
  { readonly kind: 'take'; readonly take: Take } | { readonly kind: 'pack'; readonly pack: Pack };

export type ParseResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

/** Largest file accepted, in characters (a pack of 200 long takes stays far below). */
export const MAX_DOCUMENT_CHARS = 2_000_000;

/**
 * Where version 1 takes put the nose: a version 1 fit gave only the wingspan and length, and the
 * takes were made on an A320, whose nose is 17.5 m ahead of its reference point (46.5 % of 37.6 m).
 */
export const V1_NOSE_FRACTION = 0.465;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Version 1 to 2: the fit says where the nose is. */
function addNose(take: Json): Json {
  const { fit } = take;
  if (!isObject(fit) || 'noseM' in fit || typeof fit.lengthM !== 'number') return take;
  const noseM = Math.round(fit.lengthM * V1_NOSE_FRACTION * 100) / 100;
  return { ...take, fit: { ...fit, noseM } };
}

/** A take migration applied to a take, or to every take of a pack, which get version `to`. */
const eachTake =
  (step: (take: Json) => Json, to: number) =>
  (doc: Json): Json =>
    doc.format === PACK_FORMAT && Array.isArray(doc.takes)
      ? {
          ...doc,
          takes: doc.takes.map((t: unknown) => (isObject(t) ? { ...step(t), version: to } : t)),
        }
      : step(doc);

/**
 * Migrations from version n to n + 1, keyed by n. Each one takes and returns plain JSON, so they
 * never depend on the current types.
 */
const MIGRATIONS: Readonly<Record<number, (doc: Json) => Json>> = {
  1: eachTake(addNose, 2),
  // Version 3 only adds optional fields (points of interest): a version 2 file reads as it is.
  2: eachTake((take) => take, 3),
};

const headerSchema = z.looseObject({
  format: z.enum([TAKE_FORMAT, PACK_FORMAT]),
  version: z.int().check(z.gte(1)),
});

function migrate(doc: Record<string, unknown>, from: number): Record<string, unknown> {
  let current = doc;
  for (let v = from; v < FORMAT_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`No migration from version ${String(v)}.`);
    current = { ...step(current), version: v + 1 };
  }
  return current;
}

const describe = (error: Parameters<typeof z.prettifyError>[0]): string => z.prettifyError(error);

/** Parses already-decoded JSON (a take or a pack). */
export function parseDocumentValue(value: unknown): ParseResult<ShotDirectorDocument> {
  const header = headerSchema.safeParse(value);
  if (!header.success) {
    return { ok: false, error: 'This is not a Shot Director take or pack.' };
  }
  const { format, version } = header.data;
  if (version > FORMAT_VERSION) {
    return {
      ok: false,
      error: `This file needs a newer Shot Director (format version ${String(version)}).`,
    };
  }
  let doc: Record<string, unknown>;
  try {
    doc = migrate(header.data, version);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  if (format === TAKE_FORMAT) {
    const take = takeSchema.safeParse(doc);
    return take.success
      ? { ok: true, value: { kind: 'take', take: take.data } }
      : { ok: false, error: describe(take.error) };
  }
  const pack = packSchema.safeParse(doc);
  if (!pack.success) return { ok: false, error: describe(pack.error) };
  const ids = new Set<string>();
  for (const take of pack.data.takes) {
    if (ids.has(take.id))
      return { ok: false, error: `Two takes in this pack share the id "${take.id}".` };
    ids.add(take.id);
  }
  return { ok: true, value: { kind: 'pack', pack: pack.data } };
}

/** Parses the text of a `.sdtake` or `.sdpack` file. */
export function parseDocument(text: string): ParseResult<ShotDirectorDocument> {
  if (text.length > MAX_DOCUMENT_CHARS) return { ok: false, error: 'This file is too large.' };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  return parseDocumentValue(value);
}

/** The takes a document holds, in order. */
export const documentTakes = (doc: ShotDirectorDocument): readonly Take[] =>
  doc.kind === 'take' ? [doc.take] : doc.pack.takes;

/** A take or pack as file text: stable key order, two-space indent, trailing newline. */
export const serializeDocument = (doc: Take | Pack): string => `${JSON.stringify(doc, null, 2)}\n`;
