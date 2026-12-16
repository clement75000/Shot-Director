import {
  FORMAT_VERSION,
  ROLE_LABELS,
  TAKE_FORMAT,
  aircraftModel,
  resolveRoles,
  viewMapFor,
  viewMapKey,
  viewMapSchema,
  type CameraViewType,
  type NamedView,
  type Take,
  type ViewMap,
  type ViewRole,
  type ViewedAircraft,
} from '@shot-director/take-format';
import * as z from 'zod/mini';
import type { Status } from '../protocol.ts';
import type { KeyValueStore } from '../storage.ts';
import { aircraftFromStatus } from './shape.ts';

/**
 * The player's view maps (docs/ux-flows.md, "Views"): what each of an aircraft's own views shows,
 * named by the player, kept in the simulator's storage per aircraft (its type, or its title).
 */
export const VIEW_MAPS_KEY = 'SHOT_DIRECTOR_VIEW_MAPS';
const STORED_VERSION = 1;

const storedSchema = z.object({ v: z.number(), maps: z.array(z.unknown()) });

/** The aircraft flown now, as view maps know it. */
export function viewedAircraft(status: Status | null): ViewedAircraft {
  const a = status?.aircraft;
  if (!a) return {};
  return {
    model: a.model,
    title: a.title,
    fixedViews: a.views && a.views.fixed > 0 ? a.views.fixed : undefined,
  };
}

/** The take as this aircraft plays it: the roles of its views resolved (views.ts in the format). */
export const takeForPlay = (take: Take, status: Status | null, maps: readonly ViewMap[]): Take =>
  resolveRoles(take, viewedAircraft(status), maps, aircraftFromStatus(status));

/**
 * A new map for the aircraft flown now: under its type when it has one (every livery), else under
 * its title. `null` while no aircraft is known.
 */
export function emptyMapFor(status: Status | null): Omit<ViewMap, 'views'> | null {
  const a = status?.aircraft;
  if (!a) return null;
  const model = aircraftModel(a.model ?? '');
  if (model !== '') return { model };
  const title = a.title.trim();
  return title === '' ? null : { title };
}

/** Replaces (or adds) the map for its aircraft; a map left with no views is removed. */
export function withViewMap(
  maps: readonly ViewMap[],
  aircraft: Omit<ViewMap, 'views'>,
  views: readonly NamedView[],
): ViewMap[] {
  const key = viewMapKey(aircraft);
  const rest = maps.filter((m) => viewMapKey(m) !== key);
  return views.length === 0 ? rest : [...rest, { ...aircraft, views: [...views] }];
}

/** Adds shared maps, each replacing the player's map for its aircraft. */
export const mergeViewMaps = (maps: readonly ViewMap[], added: readonly ViewMap[]): ViewMap[] =>
  added.reduce<ViewMap[]>((all, m) => withViewMap(all, m, m.views), [...maps]);

/** A view kept in a map: the same type and index replace the one there; a role moves to it. */
export function withView(views: readonly NamedView[], view: NamedView): NamedView[] {
  const same = (v: NamedView): boolean => v.type === view.type && v.index === view.index;
  const kept = views
    .filter((v) => !same(v))
    .map((v) => (view.role !== undefined && v.role === view.role ? withoutRole(v) : v));
  const at = views.findIndex(same);
  const next = [...kept];
  next.splice(at < 0 ? next.length : Math.min(at, next.length), 0, view);
  return next;
}

/** A view without its role. */
export function withoutRole(view: NamedView): NamedView {
  return { name: view.name, type: view.type, index: view.index };
}

/** How a view type reads. */
export const VIEW_TYPE_LABELS: Readonly<Record<CameraViewType, string>> = {
  pilot: 'Seat',
  instrument: 'Instrument',
  quickview: 'Quick view',
  externalQuickview: 'Outside quick view',
  fixed: 'Fixed camera',
};

/** A view's place, as the simulator numbers it: `Seat 2`, `Fixed camera 11`. */
export const viewPlace = (v: Pick<NamedView, 'type' | 'index'>): string =>
  `${VIEW_TYPE_LABELS[v.type]} ${String(v.index)}`;

/** What a view shows, or its place when it has no role. */
export const viewSays = (v: NamedView): string =>
  v.role === undefined ? viewPlace(v) : `${ROLE_LABELS[v.role]} · ${viewPlace(v)}`;

/** A one-view take, for Show (held long, the player stops it or picks the next). */
export function viewTake(view: Pick<NamedView, 'type' | 'index'>, title: string): Take {
  return {
    format: TAKE_FORMAT,
    version: FORMAT_VERSION,
    id: 'view-show',
    title: title.slice(0, 60) || 'View',
    when: {},
    fit: { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5, scaleBy: 'none' },
    shots: [{ kind: 'view', durationSec: 600, view: { type: view.type, index: view.index } }],
  };
}

/** One step of a scan: a view to show and name. */
export interface ScanStep {
  readonly type: CameraViewType;
  readonly index: number;
}

/**
 * The views a scan goes through: the seats from 1 and the fixed cameras from 0, as many as the
 * simulator counts. The counts are an upper bound: a step whose view snaps to another is skipped.
 */
export function scanSteps(views: NonNullable<Status['aircraft']>['views']): ScanStep[] {
  if (!views) return [];
  const seats = Array.from({ length: Math.min(views.pilot, 99) }, (_, i) => ({
    type: 'pilot' as const,
    index: i + 1,
  }));
  const fixed = Array.from({ length: Math.min(views.fixed, 100) }, (_, i) => ({
    type: 'fixed' as const,
    index: i,
  }));
  return [...seats, ...fixed];
}

/** Whether the camera shows this view now. */
export const showsView = (status: Status | null, step: ScanStep): boolean =>
  status?.camera?.view === step.type && status.camera.index === step.index;

/** Roles in the order the panel offers them. */
export const ROLE_ORDER: readonly ViewRole[] = [
  'captain',
  'first-officer',
  'window-left',
  'window-right',
  'wing-left',
  'wing-right',
  'engine-left',
  'engine-right',
  'tail',
  'belly',
];

export interface SavedViewMaps {
  load(): ViewMap[];
  save(maps: readonly ViewMap[]): void;
}

export function savedViewMaps(store: KeyValueStore): SavedViewMaps {
  const encode = (maps: readonly ViewMap[]): string => JSON.stringify({ v: STORED_VERSION, maps });
  let written = encode([]);
  return {
    load() {
      const text = store.get(VIEW_MAPS_KEY);
      let value: unknown = null;
      try {
        value = text === null ? null : JSON.parse(text);
      } catch {
        value = null;
      }
      const parsed = storedSchema.safeParse(value);
      const maps = parsed.success
        ? parsed.data.maps.flatMap((m) => {
            const map = viewMapSchema.safeParse(m);
            return map.success ? [map.data] : [];
          })
        : [];
      written = encode(maps);
      return maps;
    },
    save(maps) {
      const text = encode(maps);
      if (text === written) return;
      store.set(VIEW_MAPS_KEY, text);
      written = text;
    },
  };
}

/** The map the panel edits for the aircraft flown now: the player's, or the built-in one. */
export function currentViews(
  status: Status | null,
  maps: readonly ViewMap[],
): { readonly views: readonly NamedView[]; readonly builtIn: boolean } {
  const aircraft = viewedAircraft(status);
  const map = viewMapFor(aircraft, maps);
  if (!map) return { views: [], builtIn: false };
  const own = maps.some((m) => m === map);
  return { views: map.views, builtIn: !own };
}
