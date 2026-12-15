import {
  FIT_FORMAT,
  TAKE_FORMAT,
  VIEWS_FORMAT,
  documentTakes,
  parseDocument,
  type FitProfile,
  type ShareableDocument,
  type Take,
  type ViewMap,
} from '@shot-director/take-format';
import { importMessage } from './library.ts';

/**
 * Take files in the module's work folder (docs/ux-flows.md, "Share"): the panel saves a take to
 * Exports, and imports every `.sdtake` / `.sdpack` / `.sdfit` / `.sdviews` the player drops in Inbox. The module only moves
 * the text; the files are checked here, with the format's own parser.
 */
export const WORK_FOLDER = 'Shot Director’s work folder';

/**
 * Where the work folder is in MSFS 2020, as File Explorer's address bar takes it (it expands the
 * variables). The module can't tell which: it sees only its own folder, as `\\work\\`.
 */
export const WORK_FOLDER_PATHS: readonly { readonly store: string; readonly path: string }[] = [
  { store: 'Steam', path: '%APPDATA%\\Microsoft Flight Simulator\\Packages\\shot-director\\work' },
  {
    store: 'Microsoft Store',
    path: '%LOCALAPPDATA%\\Packages\\Microsoft.FlightSimulator_8wekyb3d8bbwe\\LocalState\\packages\\shot-director\\work',
  },
];

/**
 * The file a take, pack or measurement is saved as: a take's id is already a safe name; the others
 * are named after their title (`[a-z0-9-]`, as the module wants). Saving again replaces the file.
 */
export function exportFileName(doc: ShareableDocument): string {
  if (doc.format === TAKE_FORMAT) return `${doc.id}.sdtake`;
  const stem = doc.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 64)
    .replace(/-+$/, '');
  if (doc.format === FIT_FORMAT) return `${stem || 'measurement'}.sdfit`;
  if (doc.format === VIEWS_FORMAT) return `${stem || 'views'}.sdviews`;
  return `${stem || 'pack'}.sdpack`;
}

export interface InboxResult {
  readonly takes: readonly Take[];
  /** Measurements from `.sdfit` files, for the module to keep. */
  readonly profiles: readonly FitProfile[];
  /** View maps from `.sdviews` files. */
  readonly viewMaps: readonly ViewMap[];
  readonly files: number;
  /** Files that could not be imported, with why. */
  readonly problems: readonly { readonly name: string; readonly error: string }[];
}

/** Reads the Inbox files the module sent. Files saved with a byte-order mark are read too. */
export function readInbox(
  files: readonly { readonly name: string; readonly text: string }[],
  skipped: readonly { readonly name: string; readonly error: string }[] = [],
): InboxResult {
  const takes: Take[] = [];
  const profiles: FitProfile[] = [];
  const viewMaps: ViewMap[] = [];
  const problems = [...skipped];
  let read = 0;
  for (const file of files) {
    const doc = parseDocument(file.text.replace(/^\uFEFF/, ''));
    if (!doc.ok) {
      problems.push({ name: file.name, error: doc.error });
      continue;
    }
    read += 1;
    takes.push(...documentTakes(doc.value));
    if (doc.value.kind === 'fit') profiles.push(...doc.value.fit.aircraft);
    if (doc.value.kind === 'views') viewMaps.push(...doc.value.views.aircraft);
  }
  return { takes, profiles, viewMaps, files: read, problems };
}

/**
 * What the panel says after an Inbox import; `ok` is false when nothing came in. `fits` is what
 * keeping the measurements said, when there were some (`ok` false: the module refused them).
 */
export function inboxMessage(
  result: InboxResult,
  model: string | undefined,
  fits: { readonly ok: boolean; readonly text: string } | null = null,
): { readonly ok: boolean; readonly text: string } {
  const problems = result.problems.map((p) => `${p.name}: ${p.error}`).join(' ');
  const views = result.viewMaps.length;
  if (
    result.takes.length === 0 &&
    result.profiles.length === 0 &&
    views === 0 &&
    result.problems.length === 0
  ) {
    return {
      ok: false,
      text: `The Inbox is empty. Put .sdtake, .sdpack, .sdfit or .sdviews files in the Inbox folder of ${WORK_FOLDER}.`,
    };
  }
  const said = [
    ...(result.takes.length > 0 ? [importMessage(result.takes, model)] : []),
    ...(fits ? [fits.text] : []),
    ...(views > 0 ? [viewMapsMessage(result.viewMaps)] : []),
  ];
  const ok = result.takes.length > 0 || views > 0 || (fits?.ok ?? false);
  if (!ok)
    return { ok: false, text: ['Nothing imported.', ...said, problems].filter(Boolean).join(' ') };
  const read = result.files === 1 ? '' : ` Read ${String(result.files)} files.`;
  const left = problems ? ` Not imported: ${problems}` : '';
  return { ok: true, text: `${said.join(' ')}${read}${left}` };
}

/** What importing view maps says: `Added the views of the A310.` */
export function viewMapsMessage(maps: readonly ViewMap[]): string {
  const names = maps.map((m) => m.model ?? m.title ?? '');
  const first = names[0] ?? '';
  return names.length === 1
    ? `Added the views of the ${first}.`
    : `Added the views of ${String(names.length)} aircraft.`;
}
