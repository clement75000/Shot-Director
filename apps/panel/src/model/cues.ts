import type { Take } from '@shot-director/take-format';
import * as z from 'zod/mini';
import { TRIGGERS, type Command, type Status, type TriggerId } from '../protocol.ts';
import type { KeyValueStore } from '../storage.ts';
import type { LibraryEntry } from './library.ts';

/**
 * The Director's cues (docs/ux-flows.md, "Director"): each starts a take of the library when the
 * aircraft does something. The list is kept between sessions; being armed never is. The module
 * watches for the triggers (wasm/src/core/triggers.h), so cues fire with the panel closed.
 */
export const CUES_KEY = 'SHOT_DIRECTOR_CUES';
const STORED_VERSION = 1;
/** Cues armed at once (the module's limit, `kMaxCues`). */
export const MAX_CUES = 16;
/** The heights offered for climbing or descending through one, feet above the ground. */
export const CUE_HEIGHTS_FT = [200, 500, 1000, 2000, 5000] as const;
export const DEFAULT_HEIGHT_FT = 1000;

export interface Cue {
  readonly on: TriggerId;
  /** For `climb` and `descend` only. */
  readonly heightFt?: number;
  /** The library entry it plays, by key: a built-in take is then built for the aircraft flown. */
  readonly takeKey: string;
  /** Its title when it was picked, to name it if it leaves the library. */
  readonly title: string;
}

interface TriggerInfo {
  readonly label: string;
  readonly hint: string;
  /** What the aircraft is doing just after it, to offer the takes that can play then. */
  readonly onGround?: boolean;
  readonly minKt: number;
  readonly maxKt: number;
}

export const TRIGGER_INFO: Readonly<Record<TriggerId, TriggerInfo>> = {
  taxi: {
    label: 'Starts rolling',
    hint: 'As the aircraft starts to move, pushback included.',
    onGround: true,
    minKt: 5,
    maxKt: 30,
  },
  takeoffRoll: {
    label: 'Take-off roll',
    hint: 'Above 40 kt on the ground, speeding up.',
    onGround: true,
    minKt: 40,
    maxKt: 100,
  },
  rotation: {
    label: 'Rotation',
    hint: 'As the nose comes up. A take for the air starts at lift-off.',
    minKt: 40,
    maxKt: 250,
  },
  liftoff: {
    label: 'Lift-off',
    hint: 'As the wheels leave the ground.',
    onGround: false,
    minKt: 0,
    maxKt: 250,
  },
  gearUp: {
    label: 'Gear up',
    hint: 'As you raise the gear.',
    onGround: false,
    minKt: 0,
    maxKt: 1000,
  },
  climb: {
    label: 'Climbing through',
    hint: 'Above the ground, not the sea.',
    onGround: false,
    minKt: 0,
    maxKt: 1000,
  },
  descend: {
    label: 'Descending through',
    hint: 'Above the ground, not the sea.',
    onGround: false,
    minKt: 0,
    maxKt: 1000,
  },
  gearDown: {
    label: 'Gear down',
    hint: 'As you lower the gear.',
    onGround: false,
    minKt: 0,
    maxKt: 1000,
  },
  touchdown: {
    label: 'Touchdown',
    hint: 'As the wheels touch; a bounce doesn’t count again.',
    onGround: true,
    minKt: 20,
    maxKt: 250,
  },
  runwayVacated: {
    label: 'Runway vacated',
    hint: 'Once clear of the runway you landed on.',
    onGround: true,
    minKt: 0,
    maxKt: 40,
  },
  parkingBrake: {
    label: 'Parking brake set',
    hint: 'Also when you set it while holding.',
    onGround: true,
    minKt: 0,
    maxKt: 1,
  },
};

/** In the order of a flight. */
export const TRIGGER_ORDER: readonly TriggerId[] = [
  'taxi',
  'takeoffRoll',
  'rotation',
  'liftoff',
  'gearUp',
  'climb',
  'descend',
  'gearDown',
  'touchdown',
  'runwayVacated',
  'parkingBrake',
];

export const hasHeight = (on: TriggerId): boolean => on === 'climb' || on === 'descend';

/** 1000 → `1,000 ft` (Coherent has no locale data to rely on). */
export const feet = (n: number): string =>
  `${String(Math.round(n)).replace(/(\d)(?=\d{3}$)/, '$1,')} ft`;

/** `Gear up`, `Climbing through 1,000 ft`. */
export const triggerText = (c: {
  readonly on: TriggerId;
  readonly heightFt?: number | undefined;
}) =>
  c.heightFt !== undefined && hasHeight(c.on)
    ? `${TRIGGER_INFO[c.on].label} ${feet(c.heightFt)}`
    : TRIGGER_INFO[c.on].label;

/** Whether a take can play when this trigger fires: on the ground or in the air, at its speeds. */
export function suitsTrigger(on: TriggerId, take: Take): boolean {
  const t = TRIGGER_INFO[on];
  const w = take.when;
  if (t.onGround !== undefined && w.onGround !== undefined && t.onGround !== w.onGround)
    return false;
  return (w.minGroundSpeedKt ?? 0) <= t.maxKt && (w.maxGroundSpeedKt ?? Infinity) >= t.minKt;
}

/** A cue and the entry it plays; `null` when that take has left the library. */
export const cueEntry = (cue: Cue, entries: readonly LibraryEntry[]): LibraryEntry | null =>
  entries.find((e) => e.key === cue.takeKey) ?? null;

/** Lists to start from, made of built-in takes. */
export const STARTERS: readonly { readonly name: string; readonly cues: readonly Cue[] }[] = [
  {
    name: 'Departure',
    cues: [
      { on: 'takeoffRoll', takeKey: 'preset:takeoff-chase', title: 'Take-off' },
      { on: 'rotation', takeKey: 'preset:departure-wheels-up', title: 'Wheels up' },
      { on: 'gearUp', takeKey: 'preset:gear-belly', title: 'Gear and belly' },
      { on: 'climb', heightFt: 1000, takeKey: 'preset:air-full-circle', title: 'Full circle' },
    ],
  },
  {
    name: 'Arrival',
    cues: [
      { on: 'gearDown', takeKey: 'preset:main-gear', title: 'Main gear' },
      { on: 'descend', heightFt: 500, takeKey: 'preset:low-chase', title: 'Low chase' },
      { on: 'runwayVacated', takeKey: 'preset:taxi-follow', title: 'Taxi follow' },
      { on: 'parkingBrake', takeKey: 'preset:gate-orbit', title: 'Gate orbit' },
    ],
  },
];

/** The command that arms the list, leaving out cues whose take is gone. */
export function armCommand(
  cues: readonly Cue[],
  entries: readonly LibraryEntry[],
  /** The take as Play would send it now. */
  played: (e: LibraryEntry) => Take,
  options: { readonly holdSec: number; readonly maxDistanceM: number },
): Extract<Command, { op: 'arm' }> {
  return {
    op: 'arm',
    ...options,
    cues: cues.flatMap((c) => {
      const e = cueEntry(c, entries);
      if (!e) return [];
      return [
        {
          on: c.on,
          ...(hasHeight(c.on) ? { heightFt: c.heightFt ?? DEFAULT_HEIGHT_FT } : {}),
          take: played(e),
        },
      ];
    }),
  };
}

type DirectorStatus = NonNullable<Status['director']>;

/** What the panel says when a cue starts its take or is skipped. */
export function cueMessage(last: NonNullable<DirectorStatus['last']>): string {
  const what = triggerText(last);
  return last.ok
    ? `${what}: playing “${last.title}”.`
    : `${what}: “${last.title}” was skipped. ${last.error ?? ''}`.trim();
}

/** Cues still to come. */
export const cuesLeft = (d: DirectorStatus): number =>
  d.cues.filter((c) => c.state === 'waiting' || c.state === 'due').length;

const storedSchema = z.object({
  v: z.number(),
  cues: z.array(
    z.object({
      on: z.enum(TRIGGERS),
      heightFt: z.optional(z.number()),
      takeKey: z.string(),
      title: z.string(),
    }),
  ),
});

export interface SavedCues {
  load(): Cue[];
  save(cues: readonly Cue[]): void;
}

export function savedCues(store: KeyValueStore): SavedCues {
  const encode = (cues: readonly Cue[]): string => JSON.stringify({ v: STORED_VERSION, cues });
  let written = encode([]);
  return {
    load() {
      let value: unknown = null;
      try {
        value = JSON.parse(store.get(CUES_KEY) ?? 'null');
      } catch {
        value = null;
      }
      const parsed = storedSchema.safeParse(value);
      const cues = parsed.success
        ? parsed.data.cues.slice(0, MAX_CUES).map(({ on, heightFt, takeKey, title }): Cue => ({
            on,
            ...(heightFt === undefined ? {} : { heightFt }),
            takeKey,
            title,
          }))
        : [];
      written = encode(cues);
      return cues;
    },
    save(cues) {
      const text = encode(cues);
      if (text === written) return;
      store.set(CUES_KEY, text);
      written = text;
    },
  };
}
