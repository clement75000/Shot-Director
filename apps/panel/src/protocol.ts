import * as z from 'zod/mini';
import { cameraViewTypeSchema, type FitProfile, type Take } from '@shot-director/take-format';

/**
 * The CommBus protocol between this panel and the WASM module (docs/architecture.md). JSON text,
 * version 1. The module's side is wasm/src/core/controller.cpp (and module.cpp): change them together.
 *
 * - The panel sends commands on `SD_CMD`.
 * - The module answers each command on `SD_REPLY` and pushes its state on `SD_STATUS` (on every
 *   change, every 250 ms while a take plays, every second otherwise).
 */
export const PROTOCOL_VERSION = 1;
export const EVENTS = {
  command: 'SD_CMD',
  reply: 'SD_REPLY',
  status: 'SD_STATUS',
} as const;

/** What a cue can wait for (wasm/src/core/triggers.h). */
export const TRIGGERS = [
  'taxi',
  'takeoffRoll',
  'rotation',
  'liftoff',
  'gearUp',
  'gearDown',
  'climb',
  'descend',
  'touchdown',
  'runwayVacated',
  'parkingBrake',
] as const;
export type TriggerId = (typeof TRIGGERS)[number];
/** `due`: its trigger fired, and its take can't play yet. */
export const CUE_STATES = ['waiting', 'due', 'fired', 'skipped'] as const;
export type CueState = (typeof CUE_STATES)[number];

export type Command =
  | { readonly op: 'status' }
  | {
      readonly op: 'play';
      readonly take: Take;
      /** For takes of held shots. */
      readonly holdSec?: number;
      /** Where a fixed camera lets the aircraft go (LOD distance), metres. */
      readonly maxDistanceM?: number;
      /** Measuring the aircraft: while parked, the camera may go down to 0.2 m above the ground. */
      readonly measure?: boolean;
    }
  | { readonly op: 'stop' }
  /** Arms cues, replacing those armed: each starts its take, once, when its trigger fires. */
  | {
      readonly op: 'arm';
      readonly cues: readonly {
        readonly on: TriggerId;
        /** `climb` and `descend`: feet above the ground, 100 to 10000. */
        readonly heightFt?: number;
        readonly take: Take;
      }[];
      readonly holdSec?: number;
      readonly maxDistanceM?: number;
    }
  | { readonly op: 'disarm' }
  /** Writes `text` to the work folder's Exports as `file` (a take id + `.sdtake`/`.sdpack`). */
  | { readonly op: 'export'; readonly file: string; readonly text: string }
  /** Reads the take files in the work folder's Inbox (the panel parses them). */
  | { readonly op: 'inbox' }
  /** Lists the take files in Inbox and Exports, by name only. */
  | { readonly op: 'folder' }
  /** Keeps the aircraft's measured length and nose (its fit profile), used instead of the estimate. */
  | { readonly op: 'fit'; readonly lengthM: number; readonly noseM: number }
  /** Forgets the aircraft's measurement: takes fit to the estimate again. */
  | { readonly op: 'fit'; readonly forget: true }
  /** Keeps shared measurements (a `.sdfit` file or share code), for any aircraft. */
  | { readonly op: 'fit'; readonly profiles: readonly FitProfile[] }
  /** Forgets another aircraft's measurement, named as `profiles` lists it. */
  | {
      readonly op: 'fit';
      readonly forget: true;
      readonly model?: string;
      readonly title?: string;
      readonly eyepoint: readonly [number, number, number];
    }
  /** Lists the measurements kept (fit profiles). */
  | { readonly op: 'profiles' }
  /** The airport around the aircraft: `pending` until the simulator has answered. */
  | { readonly op: 'airport' }
  /** The ground's height at places (latitude, longitude): `pending` until it is measured. */
  | { readonly op: 'ground'; readonly points: readonly (readonly [number, number])[] };

export type Envelope = Command & { readonly v: number; readonly id: number };

/** A kept measurement, as the module lists it (the fit profiles format, read loosely). */
export const keptProfileSchema = z.object({
  model: z.optional(z.string()),
  title: z.optional(z.string()),
  eyepoint: z.tuple([z.number(), z.number(), z.number()]),
  lengthM: z.number(),
  noseM: z.number(),
});
export type KeptProfile = z.infer<typeof keptProfileSchema>;

const runwayEndSchema = z.object({ name: z.string(), thresholdM: z.number() });
/** An airport's runways, as the simulator gives them (take-format's `Airport`). */
export const airportSchema = z.object({
  icao: z.string(),
  name: z.string(),
  altitude: z.number(),
  runways: z.readonly(
    z.array(
      z.object({
        latitude: z.number(),
        longitude: z.number(),
        heading: z.number(),
        lengthM: z.number(),
        widthM: z.number(),
        primary: runwayEndSchema,
        secondary: runwayEndSchema,
      }),
    ),
  ),
});

export const replySchema = z.object({
  id: z.number(),
  ok: z.boolean(),
  error: z.optional(z.string()),
  /** `export`: where the file went, relative to the work folder (e.g. `Exports/x.sdtake`). */
  file: z.optional(z.string()),
  /** `inbox`: the take files found, and those left out (too large, unreadable). */
  files: z.optional(z.array(z.object({ name: z.string(), text: z.string() }))),
  skipped: z.optional(z.array(z.object({ name: z.string(), error: z.string() }))),
  /** `folder`: the take files in each folder, by name. */
  inbox: z.optional(z.array(z.string())),
  exports: z.optional(z.array(z.string())),
  /** `fit` with `profiles`: one of them is for the aircraft flown now, so takes fit it. */
  fitsNow: z.optional(z.boolean()),
  /** `profiles`: the measurements kept. Checked as a file only when shared. */
  profiles: z.optional(z.array(keptProfileSchema)),
  /** `airport`, `ground`: the simulator has been asked; send the command again in a moment. */
  pending: z.optional(z.boolean()),
  /** `airport`: the one around, or `null` when there is none within 10 km. */
  airport: z.optional(z.nullable(airportSchema)),
  /** `ground`: metres above mean sea level, in the order asked; `null` where there is none. */
  ground: z.optional(z.array(z.nullable(z.number()))),
});
export type Reply = z.infer<typeof replySchema>;

export const END_REASONS = [
  'finished',
  'stopped',
  'viewPicked',
  'notShown',
  'replaced',
  'error',
  'outOfRing',
  'tooClose',
  'outOfRange',
] as const;
export type EndReason = (typeof END_REASONS)[number];

export const statusSchema = z.object({
  v: z.number(),
  module: z.string(),
  sim: z.object({ connected: z.boolean() }),
  aircraft: z.nullable(
    z.object({
      title: z.string(),
      /** `ATC MODEL`, the aircraft type (e.g. `A20N`); empty when unknown. */
      model: z.optional(z.string()),
      onGround: z.boolean(),
      groundSpeedKt: z.number(),
      /** Where it is: degrees, and metres above mean sea level. */
      position: z.optional(
        z.object({ latitude: z.number(), longitude: z.number(), altitude: z.number() }),
      ),
      /** Degrees true. */
      headingDeg: z.optional(z.number()),
      /** 0 when the aircraft does not say. */
      wingspanM: z.number(),
      /**
       * The player's measurement (`fit`), or the module's estimate from the aircraft's size, engines
       * and eyepoint; 0 when unknown.
       */
      lengthM: z.optional(z.number()),
      /** How far the nose is ahead of the reference point (estimated, like the length). */
      noseM: z.optional(z.number()),
      /** Where the length and nose come from: the player's measurement, or the estimate. */
      fit: z.optional(z.enum(['measured', 'estimated'])),
      /** The eyepoint's height above the reference point, once the module has read it. */
      eyeHeightM: z.optional(z.number()),
      /** Its engines (`[x, y, z]`, metres from the reference point), engine 1 first: up to four. */
      engines: z.optional(z.array(z.tuple([z.number(), z.number(), z.number()]))),
      /**
       * Where its wheels touch the ground, gear down (same frame): from the aircraft's files, or
       * estimated. No `nose` with a tail wheel; absent when unknown.
       */
      gear: z.optional(
        z.object({
          nose: z.optional(z.tuple([z.number(), z.number(), z.number()])),
          left: z.tuple([z.number(), z.number(), z.number()]),
          right: z.tuple([z.number(), z.number(), z.number()]),
        }),
      ),
      /**
       * How many views of each type it has (`CAMERA VIEW TYPE AND INDEX MAX`), once the module
       * has read them. An upper bound: pilot views count from 1, and an index past the last one
       * shows the last one.
       */
      views: z.optional(
        z.object({
          pilot: z.number(),
          instrument: z.number(),
          quickview: z.number(),
          externalQuickview: z.number(),
          fixed: z.number(),
        }),
      ),
    }),
  ),
  /** The camera now: `CAMERA STATE`, and the aircraft view it shows (null for none). */
  camera: z.optional(
    z.object({
      state: z.number(),
      view: z.nullable(cameraViewTypeSchema),
      index: z.optional(z.number()),
    }),
  ),
  playing: z.nullable(
    z.object({
      takeId: z.string(),
      title: z.string(),
      elapsedSec: z.number(),
      durationSec: z.number(),
      scale: z.number(),
    }),
  ),
  last: z.nullable(
    z.object({
      /** Counts endings since the module started, so the same ending twice is told twice. */
      seq: z.number(),
      takeId: z.string(),
      reason: z.enum(END_REASONS),
      message: z.optional(z.string()),
    }),
  ),
  /** The cues armed. Absent with a module from before them. */
  director: z.optional(
    z.object({
      armed: z.boolean(),
      /** Why the last arming ended: every cue done, stopped by the player, or the flight over. */
      ended: z.optional(z.enum(['done', 'stopped', 'flightEnded'])),
      /** Empty unless armed. */
      cues: z.array(
        z.object({
          on: z.enum(TRIGGERS),
          heightFt: z.optional(z.number()),
          title: z.string(),
          state: z.enum(CUE_STATES),
        }),
      ),
      /** The last cue that started its take (`ok`) or was skipped, counted like `last` above. */
      last: z.nullable(
        z.object({
          seq: z.number(),
          on: z.enum(TRIGGERS),
          heightFt: z.optional(z.number()),
          title: z.string(),
          ok: z.boolean(),
          error: z.optional(z.string()),
        }),
      ),
    }),
  ),
});
export type Status = z.infer<typeof statusSchema>;

/** Parses a CommBus payload (the module sends a C string: trailing NULs are dropped). */
export function parsePayload<T>(schema: z.ZodMiniType<T>, payload: string): T | null {
  try {
    const result = schema.safeParse(JSON.parse(payload.replace(/\0+$/, '')));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
