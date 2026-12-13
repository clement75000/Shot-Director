/**
 * Coherent GT, the browser MSFS toolbar panels run in, is an old WebKit. It runs ES2015, but it
 * lacks the library functions added since. Calling one throws, and if that happens while the
 * script loads, the panel stays empty. The build lowers syntax to ES2015 and maps `globalThis` to
 * `window`. This module adds the newer functions the bundle calls (mostly from zod), and installs
 * each one only when it is missing. main.tsx imports it first, so it runs before any other module.
 */

function get(o: object, key: string): unknown {
  const value: unknown = Reflect.get(o, key);
  return value;
}

export function entries(o: object): [string, unknown][] {
  return Object.keys(o).map((k): [string, unknown] => [k, get(o, k)]);
}

export function values(o: object): unknown[] {
  return Object.keys(o).map((k) => get(o, k));
}

export function fromEntries(
  pairs: Iterable<readonly [PropertyKey, unknown]>,
): Record<PropertyKey, unknown> {
  const out: Record<PropertyKey, unknown> = {};
  for (const [k, v] of pairs) out[k] = v;
  return out;
}

/** Array.prototype.includes (ES2016): SameValueZero, so NaN is found and 0 matches -0. */
export function includes(this: readonly unknown[], search: unknown, fromIndex = 0): boolean {
  const n = this.length;
  for (let i = fromIndex < 0 ? Math.max(n + fromIndex, 0) : fromIndex; i < n; i++) {
    const v = this[i];
    if (v === search || Object.is(v, search)) return true;
  }
  return false;
}

/** Array.prototype.flatMap (ES2019): maps, then flattens one level. */
export function flatMap(
  this: readonly unknown[],
  fn: (value: unknown, index: number, array: readonly unknown[]) => unknown,
  thisArg?: unknown,
): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; i < this.length; i++) {
    if (!(i in this)) continue;
    const mapped: unknown = fn.call(thisArg, this[i], i, this);
    if (Array.isArray(mapped)) for (const item of mapped) out.push(item);
    else out.push(mapped);
  }
  return out;
}

/** String.prototype.padStart (ES2017). */
export function padStart(this: string, targetLength: number, padString = ' '): string {
  const s = this.valueOf();
  const need = targetLength - s.length;
  if (need <= 0 || padString === '') return s;
  return padString.repeat(Math.ceil(need / padString.length)).slice(0, need) + s;
}

function define(target: object, name: string, value: unknown): void {
  if (name in target) return;
  Object.defineProperty(target, name, { value, configurable: true, writable: true });
}

export function installPolyfills(): void {
  define(Object, 'entries', entries);
  define(Object, 'values', values);
  define(Object, 'fromEntries', fromEntries);
  define(Array.prototype, 'includes', includes);
  define(Array.prototype, 'flatMap', flatMap);
  define(String.prototype, 'padStart', padStart);
}

installPolyfills();
