import * as z from 'zod/mini';

/**
 * The take file format, version 6 (docs/take-format.md is the public specification). Files are
 * UTF-8 JSON: a single take (`.sdtake`), a pack of takes (`.sdpack`), fit profiles (`.sdfit`) or
 * view maps (`.sdviews`). Every limit below is part
 * of the contract: the WASM runtime (`wasm/src/core/take.cpp`) checks the same ones.
 *
 * Written with `zod/mini`: it tree-shakes, so the toolbar panel (which runs in the simulator's
 * browser) carries only what it uses.
 */
export const TAKE_FORMAT = 'shot-director/take';
export const PACK_FORMAT = 'shot-director/pack';
export const FORMAT_VERSION = 6;
/** Fit profiles (`.sdfit`): aircraft as players measured them. Versioned on their own. */
export const FIT_FORMAT = 'shot-director/fit';
export const FIT_FORMAT_VERSION = 1;
/** View maps (`.sdviews`): what each of an aircraft's own views shows. Versioned on their own. */
export const VIEWS_FORMAT = 'shot-director/views';
export const VIEWS_FORMAT_VERSION = 1;

/** Limits of the format (also enforced by the C++ runtime). */
export const LIMITS = {
  idLength: 64,
  titleLength: 60,
  descriptionLength: 280,
  tags: 12,
  tagLength: 24,
  shotsPerTake: 64,
  keysPerPath: 64,
  takesPerPack: 200,
  shotMinSec: 0.5,
  shotMaxSec: 600,
  /** Any coordinate, radius or anchor distance, in metres. */
  maxCoordinateM: 2000,
  /** How far a `world` camera may keep the aircraft, in metres. */
  worldRangeMinM: 20,
  worldRangeMaxM: 1000,
  /** A `world` camera's altitude, metres above mean sea level. */
  worldAltitudeMinM: -500,
  worldAltitudeMaxM: 30_000,
  holdMinSec: 2,
  holdMaxSec: 30,
  /** Aircraft a take can be bound to, and the length of each type code. */
  aircraftPerTake: 16,
  aircraftLength: 32,
  /** Aircraft in one fit profiles file, and the length of an aircraft's title. */
  profilesPerFile: 200,
  aircraftTitleLength: 256,
  /** Views named for one aircraft, and the length of a view's name. */
  viewsPerAircraft: 100,
  viewNameLength: 40,
} as const;

const between = (lo: number, hi: number) => z.number().check(z.gte(lo), z.lte(hi));
const metres = between(-LIMITS.maxCoordinateM, LIMITS.maxCoordinateM);
export const vec3Schema = z.tuple([metres, metres, metres]);

export const easeSchema = z.enum(['linear', 'inOut', 'in', 'out']);

/** The aircraft's engines, numbered as the simulator numbers them (on a twin, 1 is the left one). */
export const ENGINE_POINTS = ['engine1', 'engine2', 'engine3', 'engine4'] as const;
/**
 * Its landing gear, down (version 5): where the nose wheel and each main leg touch the ground. Left
 * and right are the pilot's. An aircraft with a tail wheel has no `gearNose`.
 */
export const GEAR_POINTS = ['gearNose', 'gearLeft', 'gearRight'] as const;
/**
 * Named points of interest: the engines and the gear. Shots can be placed near one (`near`), so
 * they find it on any aircraft.
 */
export const POINT_NAMES = [...ENGINE_POINTS, ...GEAR_POINTS] as const;
export const pointNameSchema = z.enum(POINT_NAMES);
export const pointsSchema = z.strictObject({
  engine1: z.optional(vec3Schema),
  engine2: z.optional(vec3Schema),
  engine3: z.optional(vec3Schema),
  engine4: z.optional(vec3Schema),
  gearNose: z.optional(vec3Schema),
  gearLeft: z.optional(vec3Schema),
  gearRight: z.optional(vec3Schema),
});

/** Where the camera looks. Default: the aircraft's reference point. */
export const lookSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    /** A point in the aircraft frame (metres). */
    kind: z.literal('target'),
    point: vec3Schema,
    /** Aims this many seconds ahead along the track, at the current ground speed. */
    leadSec: z.optional(between(0, 30)),
  }),
  z.strictObject({
    /** A fixed direction (degrees): heading from the aircraft's, or true for a `world` shot. */
    kind: z.literal('direction'),
    pitch: between(-89, 89),
    heading: between(-180, 180),
  }),
]);

const duration = between(LIMITS.shotMinSec, LIMITS.shotMaxSec);
const shotBase = {
  durationSec: duration,
  /** Default `inOut`. */
  ease: z.optional(easeSchema),
  look: z.optional(lookSchema),
};

/**
 * How a moving camera is attached (version 6). Absent: to the aircraft's own axes, so it pitches and
 * banks along and the aircraft stays still in the picture. `true`: it follows the position and
 * heading only, and the horizon stays straight.
 */
const levelSchema = z.optional(z.literal(true));

export const cameraViewTypeSchema = z.enum([
  'pilot',
  'instrument',
  'quickview',
  'externalQuickview',
  'fixed',
]);

/**
 * What a view shows, the same on every aircraft (version 4). A view shot with a role plays the
 * flown aircraft's view of that role when its view map has one, and a stand-in otherwise.
 * Left and right are the pilot's.
 */
export const VIEW_ROLES = [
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
] as const;
export const viewRoleSchema = z.enum(VIEW_ROLES);

/** One of an aircraft's own views: its type and its index, as the simulator numbers them. */
export const viewIndexSchema = z.int().check(z.gte(0), z.lte(99));

export const shotSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    /** A circle around the aircraft: 0° = ahead of the nose, 90° = right wing, 180° = behind. */
    kind: z.literal('orbit'),
    ...shotBase,
    radius: between(0, LIMITS.maxCoordinateM),
    height: metres,
    fromDeg: between(-1080, 1080),
    toDeg: between(-1080, 1080),
    level: levelSchema,
  }),
  z.strictObject({
    /** A smooth spline (Catmull-Rom) through keys that move with the aircraft, evenly timed. */
    kind: z.literal('path'),
    ...shotBase,
    keys: z.array(vec3Schema).check(z.minLength(2), z.maxLength(LIMITS.keysPerPath)),
    /** Heights (keys and target) are taken from the ground under the aircraft (a walk-around). */
    fromGround: z.optional(z.boolean()),
    level: levelSchema,
    /**
     * The keys and the look target are about this point of interest: on another aircraft they
     * keep their offset from it (scaled like the rest of the take), when both aircraft have it.
     */
    near: z.optional(pointNameSchema),
  }),
  z.strictObject({
    /**
     * A camera fixed in the world, laid out when the shot starts: `ahead` metres (or `aheadSec` at
     * the current ground speed), `side` (+ right), `up` from the ground under the aircraft, or
     * from the aircraft without `aboveGround`. The aircraft rolls or flies past it.
     */
    kind: z.literal('fixed'),
    ...shotBase,
    anchor: z.strictObject({
      ahead: z.optional(metres),
      aheadSec: z.optional(between(0, 120)),
      side: metres,
      up: metres,
      aboveGround: z.boolean(),
    }),
  }),
  z.strictObject({
    /**
     * A camera at a place in the world (version 6): beside a runway, for instance. It plays while the
     * aircraft is within `rangeM` of it, and ends once the aircraft has left.
     */
    kind: z.literal('world'),
    ...shotBase,
    at: z.strictObject({
      latitude: between(-90, 90),
      longitude: between(-180, 180),
      /** Metres above mean sea level. */
      altitude: between(LIMITS.worldAltitudeMinM, LIMITS.worldAltitudeMaxM),
    }),
    rangeM: between(LIMITS.worldRangeMinM, LIMITS.worldRangeMaxM),
  }),
  z.strictObject({
    /** One of the aircraft's own views (seat, instrument, fixed camera…), held for the shot. */
    kind: z.literal('view'),
    durationSec: duration,
    view: z.strictObject({
      type: cameraViewTypeSchema,
      index: viewIndexSchema,
      /** What the view shows (version 4): another aircraft plays its own view of this role. */
      role: z.optional(viewRoleSchema),
    }),
  }),
]);

export const whenSchema = z.strictObject({
  /** true: on the ground only; false: in flight only; absent: anywhere. */
  onGround: z.optional(z.boolean()),
  minGroundSpeedKt: z.optional(between(0, 1000)),
  maxGroundSpeedKt: z.optional(between(0, 1000)),
  /**
   * Only on these aircraft types: the simulator's `ATC MODEL` (e.g. `A20N`, `C172`), the same for
   * every livery. Absent: any aircraft, fitted to its shape.
   */
  aircraft: z.optional(
    z
      .array(z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.aircraftLength)))
      .check(z.minLength(1), z.maxLength(LIMITS.aircraftPerTake)),
  ),
});

/**
 * The aircraft the take was made on, and how it adapts to another one (unless `scaleBy` is
 * `none`): across by the ratio of wingspans, along by the ratio of lengths with the noses lined
 * up, and up by the ratio `scaleBy` names.
 */
export const fitSchema = z.strictObject({
  wingspanM: between(1, 120),
  lengthM: between(1, 120),
  /** How far the nose is ahead of the reference point (negative: behind it). */
  noseM: between(-120, 120),
  scaleBy: z.enum(['none', 'wingspan', 'length']),
  /** Where the aircraft's points of interest are (version 3), for shots placed `near` one. */
  points: z.optional(pointsSchema),
});

const text = (max: number) => z.string().check(z.maxLength(max));
const meta = {
  title: z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.titleLength)),
  description: z.optional(text(LIMITS.descriptionLength)),
  author: z.optional(text(LIMITS.titleLength)),
  /** An SPDX identifier, e.g. `CC-BY-4.0`. */
  license: z.optional(text(40)),
};

export const takeIdSchema = z
  .string()
  .check(
    z.regex(
      /^[a-z0-9][a-z0-9-]*$/,
      'Use lowercase letters, digits and dashes, starting with a letter or digit.',
    ),
    z.maxLength(LIMITS.idLength),
  );

export const takeSchema = z.strictObject({
  format: z.literal(TAKE_FORMAT),
  version: z.literal(FORMAT_VERSION),
  id: takeIdSchema,
  ...meta,
  tags: z.optional(
    z
      .array(z.string().check(z.minLength(1), z.maxLength(LIMITS.tagLength)))
      .check(z.maxLength(LIMITS.tags)),
  ),
  when: whenSchema,
  fit: fitSchema,
  /** Held shots: every shot lasts the player's hold time instead of its own duration. */
  holds: z.optional(z.boolean()),
  shots: z.array(shotSchema).check(z.minLength(1), z.maxLength(LIMITS.shotsPerTake)),
});

export const packSchema = z.strictObject({
  format: z.literal(PACK_FORMAT),
  version: z.literal(FORMAT_VERSION),
  ...meta,
  takes: z.array(takeSchema).check(z.minLength(1), z.maxLength(LIMITS.takesPerPack)),
});

/**
 * One aircraft as a player measured it (Measure in the panel), so others flying it skip measuring:
 * its type or title, the eyepoint it was measured with (camera positions are relative to it, and two
 * aircraft of one type can put it in different places), its length and where its nose is.
 */
export const fitProfileSchema = z
  .strictObject({
    /** The simulator's `ATC MODEL` (e.g. `A20N`): the profile is for every aircraft of this type. */
    model: z.optional(
      z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.aircraftLength)),
    ),
    /** The aircraft's title. Without `model`, the profile is for aircraft of this title only. */
    title: z.optional(
      z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.aircraftTitleLength)),
    ),
    /** `EYEPOINT POSITION` when it was measured, metres from the reference point. */
    eyepoint: vec3Schema,
    lengthM: between(1, 120),
    /** How far the nose is ahead of the reference point (negative: behind it). */
    noseM: between(-120, 120),
  })
  .check(
    z.refine((p) => p.model !== undefined || p.title !== undefined, {
      error: 'Give the aircraft type (model) or its title.',
    }),
  );

export const fitFileSchema = z.strictObject({
  format: z.literal(FIT_FORMAT),
  version: z.literal(FIT_FORMAT_VERSION),
  ...meta,
  aircraft: z.array(fitProfileSchema).check(z.minLength(1), z.maxLength(LIMITS.profilesPerFile)),
});

const aircraftModelText = z
  .string()
  .check(z.trim(), z.minLength(1), z.maxLength(LIMITS.aircraftLength));
const aircraftTitleText = z
  .string()
  .check(z.trim(), z.minLength(1), z.maxLength(LIMITS.aircraftTitleLength));

/** A view a player named: what it is called, which view it is, and what it shows. */
export const namedViewSchema = z.strictObject({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(LIMITS.viewNameLength)),
  type: cameraViewTypeSchema,
  index: viewIndexSchema,
  role: z.optional(viewRoleSchema),
});

/** The views of one aircraft type (or title), as a player named them. */
export const viewMapSchema = z
  .strictObject({
    model: z.optional(aircraftModelText),
    title: z.optional(aircraftTitleText),
    views: z.array(namedViewSchema).check(z.minLength(1), z.maxLength(LIMITS.viewsPerAircraft)),
  })
  .check(
    z.refine((m) => m.model !== undefined || m.title !== undefined, {
      error: 'Give the aircraft type (model) or its title.',
    }),
  );

export const viewsFileSchema = z.strictObject({
  format: z.literal(VIEWS_FORMAT),
  version: z.literal(VIEWS_FORMAT_VERSION),
  ...meta,
  aircraft: z.array(viewMapSchema).check(z.minLength(1), z.maxLength(LIMITS.profilesPerFile)),
});

export type Ease = z.infer<typeof easeSchema>;
export type Look = z.infer<typeof lookSchema>;
export type Shot = z.infer<typeof shotSchema>;
export type CameraShot = Exclude<Shot, { kind: 'view' }>;
export type ViewShot = Extract<Shot, { kind: 'view' }>;
export type CameraViewType = z.infer<typeof cameraViewTypeSchema>;
export type TakeWhen = z.infer<typeof whenSchema>;
export type TakeFit = z.infer<typeof fitSchema>;
export type PointName = z.infer<typeof pointNameSchema>;
export type Points = z.infer<typeof pointsSchema>;
export type Take = z.infer<typeof takeSchema>;
export type Pack = z.infer<typeof packSchema>;
export type FitProfile = z.infer<typeof fitProfileSchema>;
export type FitFile = z.infer<typeof fitFileSchema>;
export type ViewRole = z.infer<typeof viewRoleSchema>;
export type NamedView = z.infer<typeof namedViewSchema>;
export type ViewMap = z.infer<typeof viewMapSchema>;
export type ViewsFile = z.infer<typeof viewsFileSchema>;
