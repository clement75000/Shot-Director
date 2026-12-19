/**
 * The module's version as App-Installer names builds: `<channel>-<commit count>-<short sha>`. CI
 * builds the module as `x.y.z-<channel>.<count>.<sha>` (.github/workflows/ci.yml); a tagged release
 * (`0.1.0`, `0.1.0-beta.1`) or a local build (`0.1.0-local`) keeps its own name.
 */
export function buildName(version: string): string {
  const match = /^\d+\.\d+\.\d+-(stable|dev)\.(\d+)\.([0-9a-f]{7,40})$/.exec(version);
  return match ? `${match[1] ?? ''}-${match[2] ?? ''}-${(match[3] ?? '').slice(0, 7)}` : version;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A date as App-Installer shows it, e.g. "Dec 19, 2026", in local time. Written out by hand:
 * Coherent GT has no `Intl`. `undefined` when the date can't be read.
 */
export function buildDate(iso: string | undefined): string | undefined {
  if (iso === undefined) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return `${MONTHS[date.getMonth()] ?? ''} ${String(date.getDate())}, ${String(date.getFullYear())}`;
}

/** "dev-173-b7d18a0 · Dec 19, 2026", or the name alone when the date is unknown. */
export function describeBuild(version: string, builtAt: string | undefined): string {
  const date = buildDate(builtAt);
  return date === undefined ? buildName(version) : `${buildName(version)} · ${date}`;
}

/** When this panel was built, from build.ts; `undefined` in tests and the preview. */
export const BUILT_AT: string | undefined =
  typeof __SD_BUILT_AT__ === 'string' ? __SD_BUILT_AT__ : undefined;
