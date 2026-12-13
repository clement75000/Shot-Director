import {
  FORMAT_VERSION,
  LIMITS,
  PACK_FORMAT,
  parseDocumentValue,
  type Pack,
  type Take,
} from '@shot-director/take-format';

/**
 * Make a pack (docs/ux-flows.md, "Share"): the player's and imported takes, with a title, an author
 * and a licence. The licence says how others may reuse the takes (ADR-0004: take files are data).
 */
export const PACK_LICENCES: readonly { readonly id: string | null; readonly label: string }[] = [
  { id: 'CC-BY-4.0', label: 'Credit me' },
  { id: 'CC-BY-SA-4.0', label: 'Credit, share alike' },
  { id: 'CC0-1.0', label: 'No conditions' },
  { id: null, label: 'All rights reserved' },
];
export const DEFAULT_LICENCE = 'CC-BY-4.0';

export interface PackDetails {
  readonly title: string;
  readonly author: string;
  /** An SPDX id, or `null` for none. */
  readonly license: string | null;
}

/** The pack, checked by the format's own parser, or why it can't be made yet. */
export function makePack(
  takes: readonly Take[],
  details: PackDetails,
): { readonly ok: true; readonly pack: Pack } | { readonly ok: false; readonly reason: string } {
  const title = details.title.trim();
  if (takes.length === 0) return { ok: false, reason: 'Pick at least one take.' };
  if (takes.length > LIMITS.takesPerPack) {
    return { ok: false, reason: `A pack holds at most ${String(LIMITS.takesPerPack)} takes.` };
  }
  if (title === '') return { ok: false, reason: 'Give the pack a title.' };
  const author = details.author.trim();
  const parsed = parseDocumentValue({
    format: PACK_FORMAT,
    version: FORMAT_VERSION,
    title,
    ...(author === '' ? {} : { author }),
    ...(details.license === null ? {} : { license: details.license }),
    takes,
  });
  if (!parsed.ok) return { ok: false, reason: parsed.error };
  return parsed.value.kind === 'pack'
    ? { ok: true, pack: parsed.value.pack }
    : { ok: false, reason: 'This is not a pack.' };
}
