import type { Vec3 } from './geometry.ts';
import { aircraftModel, fitTo, type AircraftSize } from './evaluator.ts';
import {
  LIMITS,
  VIEWS_FORMAT,
  VIEWS_FORMAT_VERSION,
  type CameraViewType,
  type NamedView,
  type Shot,
  type Take,
  type ViewMap,
  type ViewRole,
  type ViewsFile,
} from './schema.ts';
import { BUILT_IN_VIEWS } from './view-maps.generated.ts';
import { engineOn, shapeSize, type ShapeSize } from './templates.ts';

/**
 * View maps (docs/take-format.md, "View maps"): what each of an aircraft's own views shows. A view
 * shot with a `role` plays the flown aircraft's view of that role, from the player's map of it, or
 * else the map built in for its type; without either, a stand-in.
 */

/** The aircraft a view map is for, as a key: `model:` and its type, or `title:` and its title. */
export function viewMapKey(map: Pick<ViewMap, 'model' | 'title'>): string {
  const model = aircraftModel(map.model ?? '');
  return model !== '' ? `model:${model}` : `title:${(map.title ?? '').trim()}`;
}

/** The aircraft flown now, as far as its views go. */
export interface ViewedAircraft {
  /** `ATC MODEL`. */
  readonly model?: string | undefined;
  readonly title?: string | undefined;
  /** How many fixed views it has (`CAMERA VIEW TYPE AND INDEX MAX:5`), when the module said. */
  readonly fixedViews?: number | undefined;
}

/** An aircraft's named views: a player's map, or a built-in one. */
export interface ViewList {
  readonly views: readonly NamedView[];
}

/** A map built in for one aircraft type, from its `cameras.cfg`. */
export interface BuiltInViewMap {
  readonly model: string;
  /** The type's translated names: the simulator gives `ATC MODEL` translated when it can. */
  readonly names: readonly string[];
  /** Its fixed views: two aircraft of one type with different cameras tell apart by it. */
  readonly fixedViews: number;
  readonly views: readonly NamedView[];
}

const TYPE_CODES: Readonly<Record<string, CameraViewType>> = { p: 'pilot', f: 'fixed' };

/** The built-in maps, unpacked from their compact form once. */
export const BUILT_IN_VIEW_MAPS: readonly BuiltInViewMap[] = BUILT_IN_VIEWS.map(
  ([model, fixedViews, views, names = []]) => ({
    model,
    names,
    fixedViews,
    views: views.map(([name, code, index, role]) => {
      const view: NamedView = { name, type: TYPE_CODES[code] ?? 'fixed', index };
      return role ? { ...view, role } : view;
    }),
  }),
);

/**
 * The map for the aircraft flown now: the player's own for its title, else for its type, else the
 * built-in one for its type (and number of fixed views, when known).
 */
export function viewMapFor(
  aircraft: ViewedAircraft,
  maps: readonly ViewMap[],
): ViewList | undefined {
  const model = aircraftModel(aircraft.model ?? '');
  const title = (aircraft.title ?? '').trim();
  const byTitle =
    title !== '' ? maps.find((m) => m.title?.trim() === title && !m.model) : undefined;
  if (byTitle) return byTitle;
  if (model === '') return undefined;
  const byModel = maps.find((m) => m.model !== undefined && aircraftModel(m.model) === model);
  if (byModel) return byModel;
  const builtIn = BUILT_IN_VIEW_MAPS.filter((m) => m.model === model || m.names.includes(model));
  return (
    builtIn.find((m) => m.fixedViews === aircraft.fixedViews) ??
    (aircraft.fixedViews === undefined ? builtIn[0] : undefined)
  );
}

/** The map's view of a role, if it has one. */
export const viewOfRole = (map: ViewList | undefined, role: ViewRole): NamedView | undefined =>
  map?.views.find((v) => v.role === role);

/** How a role reads in the panel. */
export const ROLE_LABELS: Readonly<Record<ViewRole, string>> = {
  captain: 'Captain',
  'first-officer': 'First officer',
  'window-left': 'Left window',
  'window-right': 'Right window',
  'wing-left': 'Left wing',
  'wing-right': 'Right wing',
  'engine-left': 'Left engine',
  'engine-right': 'Right engine',
  tail: 'Tail',
  belly: 'Belly',
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const cm = (v: number): number => Math.round(v * 100) / 100;
const pt = (x: number, y: number, z: number): [number, number, number] => [cm(x), cm(y), cm(z)];

/**
 * A still camera standing in for a role the aircraft has no view of, placed from its size: on the
 * fin, under the belly, at a window, over a wing or beside an engine.
 */
export function standInShot(role: ViewRole, size: ShapeSize, durationSec: number): Shot {
  const { wingspanM: w, lengthM: l, noseM: n } = size;
  const r = clamp(l * 0.055, 0.5, 3.6); // fuselage radius
  const root = n - l * 0.45; // where the wing meets the fuselage
  const side = role.endsWith('-left') ? -1 : 1;
  let at: Vec3;
  let look: Vec3;
  switch (role) {
    case 'captain':
    case 'first-officer':
    case 'tail':
      // Seats always have a pilot view; this one is only reached for the tail.
      at = [0, r + l * 0.16, n - l * 0.93];
      look = [0, r * 0.5, n - l * 0.1];
      break;
    case 'belly':
      at = [0, -(r + 0.3), root + l * 0.1];
      look = [0, -(r + l * 0.05), n + l * 0.3];
      break;
    case 'window-left':
    case 'window-right':
      // A seat behind the wing, looking forward along it: clear of a high wing's strut, which
      // meets the fuselage at the root (found live on the C208).
      at = [side * (r + 0.3), r * 0.35, root - l * 0.1];
      look = [side * w * 0.4, -r * 0.2, root + l * 0.04];
      break;
    case 'wing-left':
    case 'wing-right':
      at = [side * r * 0.7, r + 0.4, root - l * 0.02];
      look = [side * w * 0.45, 0, root - l * 0.15];
      break;
    case 'engine-left':
    case 'engine-right': {
      // Behind, outboard and above the engine, clear of a big nacelle (found live on the A310).
      const [x, y, z] = engineOn(size, side).at;
      at = [x + side * Math.max(3, w * 0.1), y + Math.max(1.5, r * 0.8), z - l * 0.18];
      look = [x, y, z + l * 0.02];
      break;
    }
  }
  const p = pt(at[0], at[1], at[2]);
  return {
    kind: 'path',
    durationSec,
    ease: 'linear',
    keys: [p, [...p]],
    look: { kind: 'target', point: pt(look[0], look[1], look[2]) },
  };
}

/** Whether a take is bound to the aircraft type flown now. */
const boundTo = (take: Take, model: string): boolean =>
  model !== '' && (take.when.aircraft ?? []).some((m) => aircraftModel(m) === model);

/**
 * The take as the flown aircraft plays it: each view shot with a role becomes the aircraft's view
 * of that role (its map's), or, when it has none, the view as written if the take is for this
 * type, the captain's seat for a seat, or a still camera standing in. Other shots are unchanged.
 *
 * Stand-ins are placed on the flown aircraft (`flown`, as the module knows it: its engines when
 * known, its nose estimated when not), then written in the take's own frame by the fit the module
 * plays it with (no nose, no shift), so that fit brings them back onto it.
 */
export function resolveRoles(
  take: Take,
  aircraft: ViewedAircraft,
  maps: readonly ViewMap[],
  flown: AircraftSize | null,
): Take {
  if (!take.shots.some((s) => s.kind === 'view' && s.view.role !== undefined)) return take;
  const map = viewMapFor(aircraft, maps);
  const bound = boundTo(take, aircraftModel(aircraft.model ?? ''));
  const flownSize = shapeSize(flown);
  const f = fitTo(take.fit, flown ?? flownSize);
  const back = ([x, y, z]: readonly number[]): [number, number, number] => [
    cm((x ?? 0) / f.x),
    cm((y ?? 0) / f.y),
    cm(((z ?? 0) - f.shiftZ) / f.z),
  ];
  const standIn = (role: ViewRole, durationSec: number): Shot => {
    const shot = standInShot(role, flownSize, durationSec);
    if (shot.kind !== 'path') return shot;
    return {
      ...shot,
      keys: shot.keys.map(back),
      ...(shot.look?.kind === 'target'
        ? { look: { kind: 'target', point: back(shot.look.point) } }
        : {}),
    };
  };
  const shots = take.shots.map((shot): Shot => {
    if (shot.kind !== 'view' || shot.view.role === undefined) return shot;
    const role = shot.view.role;
    const own = viewOfRole(map, role);
    if (own) return { ...shot, view: { type: own.type, index: own.index, role } };
    if (bound) return shot;
    if (role === 'captain' || role === 'first-officer') {
      return { ...shot, view: { type: 'pilot', index: 1, role } };
    }
    return standIn(role, shot.durationSec);
  });
  return { ...take, shots };
}

/** A view maps file holding these maps (1–200), titled after the aircraft. */
export function viewsFile(maps: readonly ViewMap[]): ViewsFile {
  const first = maps[0];
  const name = first ? viewMapKey(first).replace(/^\w+:/, '') : '';
  const title = maps.length === 1 ? `${name} views` : `${String(maps.length)} aircraft views`;
  return {
    format: VIEWS_FORMAT,
    version: VIEWS_FORMAT_VERSION,
    title: title.slice(0, LIMITS.titleLength),
    aircraft: maps.slice(0, LIMITS.profilesPerFile),
  };
}

// --- cameras.cfg -------------------------------------------------------------------------------

/** One `[CAMERADEFINITION.n]` of a `cameras.cfg`, as far as views go. */
export interface CameraDefinition {
  readonly title: string;
  readonly category: string;
  readonly subCategory: string;
  readonly subCategoryItem: string;
  /** `InitialXyz`'s x: which side the camera is on (+ right). */
  readonly x: number;
}

/** The camera definitions of a `cameras.cfg`, in the order of their numbers. */
export function readCamerasCfg(text: string): CameraDefinition[] {
  const parts = text.split(/^[ \t]*\[CAMERADEFINITION\.(\d+)\][^\n]*$/im);
  const defs: { n: number; def: CameraDefinition }[] = [];
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const body = (parts[i + 1] ?? '').split(/^[ \t]*\[/m)[0] ?? '';
    const fields = new Map<string, string>();
    for (const raw of body.split(/\r?\n/)) {
      const line = raw.split(';')[0] ?? '';
      const m = /^\s*(\w+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m?.[1] && m[2] !== undefined) fields.set(m[1].toLowerCase(), m[2].replace(/^"|"$/g, ''));
    }
    defs.push({
      n: Number(parts[i]),
      def: {
        title: fields.get('title') ?? '',
        category: (fields.get('category') ?? '').toLowerCase(),
        subCategory: (fields.get('subcategory') ?? '').toLowerCase(),
        subCategoryItem: (fields.get('subcategoryitem') ?? '').toLowerCase(),
        x: Number((fields.get('initialxyz') ?? '0').split(',')[0]) || 0,
      },
    });
  }
  return defs.sort((a, b) => a.n - b.n).map((d) => d.def);
}

/** A camera's title as a player reads it: `FixedOnPlane_WingLeft` → `Wing left`. */
export function cameraName(title: string): string {
  const words = title
    .replace(/^(FixedOnPlane[a-z]?|FixedCam)_?/i, '')
    .replace(/\[\d+\]/g, '')
    .replace(/_/g, ' ')
    .replace(/co-?pilot/gi, 'Copilot')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .trim()
    .toLowerCase();
  const name = words === '' ? title.trim() : words.charAt(0).toUpperCase() + words.slice(1);
  return name.slice(0, LIMITS.viewNameLength);
}

/** The side a camera's title or position puts it on. */
const sideOf = (def: CameraDefinition): 'left' | 'right' =>
  /left/i.test(def.title)
    ? 'left'
    : /right/i.test(def.title)
      ? 'right'
      : def.x < 0
        ? 'left'
        : 'right';

/** What a fixed camera shows, from its title (and side); none when the title does not say. */
function fixedRole(def: CameraDefinition): ViewRole | undefined {
  const t = def.title.toLowerCase();
  if (/porthole|window|cabin|pax|passenger|above wing|behind wing|forward wing/.test(t))
    return `window-${sideOf(def)}`;
  if (/engine|motors?\d*\b|nacelle/.test(t)) return `engine-${sideOf(def)}`;
  if (/deice|lights?\b|flaps|ailerons|rudder|elevator|gear|propeller|spinner|rotor/.test(t))
    return undefined;
  if (t.includes('wing')) return `wing-${sideOf(def)}`;
  if (/(^|_)tail$/.test(t)) return 'tail';
  if (t.includes('belly')) return 'belly';
  return undefined;
}

/**
 * The views a `cameras.cfg` gives, as the simulator numbers them: pilot views from 1 in the order
 * of the `Pilot` sub-category, fixed views from 0 in the order of the `FixedOnPlane` category
 * (found live on the A310 and the A32NX). Each role goes to the first view that shows it.
 */
export function viewsFromCamerasCfg(text: string): NamedView[] {
  const defs = readCamerasCfg(text);
  const views: NamedView[] = [];
  const taken = new Set<ViewRole>();
  const add = (view: NamedView, role: ViewRole | undefined): void => {
    if (role && !taken.has(role)) {
      taken.add(role);
      views.push({ ...view, role });
    } else {
      views.push(view);
    }
  };
  const pilots = defs.filter((d) => d.category === 'cockpit' && d.subCategory === 'pilot');
  pilots.forEach((d, i) => {
    const item = `${d.subCategoryItem} ${d.title}`.toLowerCase();
    const role: ViewRole | undefined =
      i === 0 ? 'captain' : /co-?pilot/.test(item) ? 'first-officer' : undefined;
    add({ name: cameraName(d.title), type: 'pilot', index: i + 1 }, role);
  });
  defs
    .filter((d) => d.category === 'fixedonplane')
    .forEach((d, i) => {
      add({ name: cameraName(d.title), type: 'fixed', index: i }, fixedRole(d));
    });
  return views.slice(0, LIMITS.viewsPerAircraft);
}
