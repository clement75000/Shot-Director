import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import {
  parseDocumentValue,
  type ParseResult,
  type ShareableDocument,
  type ShotDirectorDocument,
} from './document.ts';

/**
 * Share codes: a take, a pack or fit profiles as one line of text that survives Discord, forums and comments.
 * `SD1.` + base64url(deflate(minified JSON)). The prefix names the codec version, not the format
 * version (that one is inside the JSON).
 */
export const SHARE_CODE_PREFIX = 'SD1.';
/** Largest share code accepted, and largest JSON it may inflate to (zip-bomb guard). */
export const MAX_SHARE_CODE_CHARS = 200_000;
export const MAX_INFLATED_BYTES = 2_000_000;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const LOOKUP = new Map(Array.from({ length: 64 }, (_, i) => [ALPHABET.charAt(i), i] as const));

/** base64url without padding. Written out here: the panel's browser has no `Buffer`. */
export function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += ALPHABET.charAt((n >> 18) & 63) + ALPHABET.charAt((n >> 12) & 63);
    if (b !== undefined) out += ALPHABET.charAt((n >> 6) & 63);
    if (c !== undefined) out += ALPHABET.charAt(n & 63);
  }
  return out;
}

export function fromBase64Url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < text.length; i += 4) {
    const chunk = text.slice(i, i + 4);
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const ch = chunk.charAt(k);
      const v = ch === '' ? 0 : LOOKUP.get(ch);
      if (v === undefined) return null;
      n = (n << 6) | v;
    }
    bytes[o++] = (n >> 16) & 255;
    if (chunk.length > 2) bytes[o++] = (n >> 8) & 255;
    if (chunk.length > 3) bytes[o++] = n & 255;
  }
  return bytes.subarray(0, o);
}

export function encodeShareCode(doc: ShareableDocument): string {
  return SHARE_CODE_PREFIX + toBase64Url(deflateSync(strToU8(JSON.stringify(doc)), { level: 9 }));
}

/** Decodes a pasted share code. Whitespace and line breaks inside it are ignored. */
export function decodeShareCode(input: string): ParseResult<ShotDirectorDocument> {
  const code = input.replace(/\s+/g, '');
  if (!code.startsWith(SHARE_CODE_PREFIX)) {
    return { ok: false, error: 'A share code starts with SD1.' };
  }
  if (code.length > MAX_SHARE_CODE_CHARS)
    return { ok: false, error: 'This share code is too long.' };
  const bytes = fromBase64Url(code.slice(SHARE_CODE_PREFIX.length));
  if (!bytes) return { ok: false, error: 'This share code is damaged (unexpected characters).' };
  let json: string;
  try {
    const inflated = inflateSync(bytes, { out: new Uint8Array(MAX_INFLATED_BYTES) });
    if (inflated.length >= MAX_INFLATED_BYTES) {
      return { ok: false, error: 'This share code is too large.' };
    }
    json = strFromU8(inflated);
  } catch {
    return { ok: false, error: 'This share code is damaged or incomplete.' };
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { ok: false, error: 'This share code is damaged or incomplete.' };
  }
  return parseDocumentValue(value);
}
