import { RAD, type Vec3 } from './geometry.ts';
import { aircraftModel, fitTo, shotMapping, type AircraftSize, type Fit } from './evaluator.ts';
import {
  FORMAT_VERSION,
  LIMITS,
  TAKE_FORMAT,
  type CameraViewType,
  type Look,
  type Shot,
  type Take,
  type TakeFit,
  type TakeWhen,
  type ViewRole,
} from './schema.ts';
import { shapeSize } from './templates.ts';

/**
 * Sequences (docs/ux-flows.md, "Sequence"): one take made of steps, each one of the aircraft's own
 * views (by role, so it plays on any aircraft) or a camera take from the library. Takes made on
 * other aircraft are copied onto the aircraft flown now, so every step shares one fit: the
 * sequence then adapts to other aircraft like any take.
 */
export type SequenceStep =
  | {
      readonly kind: 'view';
      readonly name: string;
      readonly view: {
        readonly type: CameraViewType;
        readonly index: number;
        readonly role?: ViewRole;
      };
      readonly durationSec: number;
    }
  | { readonly kind: 'take'; readonly take: Take };

export interface SequenceInput {
  readonly id: string;
  readonly title: string;
  readonly steps: readonly SequenceStep[];
  /**
   * The aircraft flown now, as the module knows it (no nose until it is measured or read): the
   * steps are copied onto it as the module would play them, and its size is the sequence's fit.
   */
  readonly aircraft: AircraftSize | null;
  /** Its type (`ATC MODEL`): a view without a role keeps the sequence to it. */
  readonly model?: string | undefined;
  /** How long a held shot lasts (takes with `holds`). */
  readonly holdSec: number;
  /** Seconds the camera glides from one move to the next; 0 cuts. */
  readonly blendSec: number;
}

export type SequenceResult =
  { readonly ok: true; readonly take: Take } | { readonly ok: false; readonly error: string };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const cm = (v: number): number =>
  Math.round(clamp(v, -LIMITS.maxCoordinateM, LIMITS.maxCoordinateM) * 100) / 100 || 0;
const point = ([x, y, z]: Vec3): [number, number, number] => [cm(x), cm(y), cm(z)];
const fitted = ([x, y, z]: Vec3, f: Fit): Vec3 => [x * f.x, y * f.y, z * f.z + f.shiftZ];
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

/** The largest step, in degrees, between keys of an orbit that became a path. */
export const ORBIT_STEP_DEG = 10;

/**
 * A take's shots as they play on the aircraft `to`, in its frame: positions, look targets and
 * anchors are mapped by the take's fit. An orbit stays an orbit when the aircraft scales the same
 * across and along; otherwise it becomes the path it draws (an ellipse). Held shots last `holdSec`.
 * `to` is the aircraft as the module knows it: without its nose, the take's is kept (no shift).
 */
export function refitShots(take: Take, to: AircraftSize, holdSec: number): Shot[] {
  const f = fitTo(take.fit, to);
  const held = (durationSec: number): number =>
    take.holds === true ? clamp(holdSec, LIMITS.holdMinSec, LIMITS.holdMaxSec) : durationSec;
  return take.shots.map((shot): Shot => {
    const map = shotMapping(take, shot, f, to);
    const look = (l: Look | undefined): { look?: Look } =>
      l === undefined
        ? {}
        : { look: l.kind === 'target' ? { ...l, point: point(map(l.point)) } : l };
    switch (shot.kind) {
      case 'view':
        return { ...shot, durationSec: held(shot.durationSec) };
      case 'path':
        return {
          ...shot,
          durationSec: held(shot.durationSec),
          keys: shot.keys.map((k) => point(map(k, shot.fromGround === true))),
          ...look(shot.look),
        };
      case 'world':
        // Its place is a place in the world, whatever the aircraft.
        return { ...shot, durationSec: held(shot.durationSec), ...look(shot.look) };
      case 'fixed': {
        const { ahead, side, up, aboveGround } = shot.anchor;
        return {
          ...shot,
          durationSec: held(shot.durationSec),
          anchor: {
            ...shot.anchor,
            ...(ahead === undefined ? {} : { ahead: cm(ahead * f.z + f.shiftZ) }),
            side: cm(side * f.x),
            up: aboveGround ? up : cm(up * f.y),
          },
          ...look(shot.look),
        };
      }
      case 'orbit': {
        if (near(f.x, f.z) && near(f.shiftZ, 0)) {
          return {
            ...shot,
            durationSec: held(shot.durationSec),
            radius: cm(shot.radius * f.x),
            height: cm(shot.height * f.y),
            ...look(shot.look),
          };
        }
        const turn = shot.toDeg - shot.fromDeg;
        const steps = clamp(Math.ceil(Math.abs(turn) / ORBIT_STEP_DEG), 1, LIMITS.keysPerPath - 1);
        const keys = Array.from({ length: steps + 1 }, (_, i) => {
          const a = (shot.fromDeg + (turn * i) / steps) * RAD;
          return point(
            fitted([shot.radius * Math.sin(a), shot.height, shot.radius * Math.cos(a)], f),
          );
        });
        return {
          kind: 'path',
          durationSec: held(shot.durationSec),
          ...(shot.ease === undefined ? {} : { ease: shot.ease }),
          keys,
          ...(shot.level === undefined ? {} : { level: shot.level }),
          ...look(shot.look ?? { kind: 'target', point: [0, 0, 0] }),
        };
      }
    }
  });
}

/** Where a camera move starts or ends (aircraft frame), for a blend; `null` for views and cameras that stay put. */
function endPoint(shot: Shot, end: 'start' | 'end'): Vec3 | null {
  switch (shot.kind) {
    case 'path': {
      if (shot.fromGround === true) return null;
      const k = end === 'start' ? shot.keys[0] : shot.keys[shot.keys.length - 1];
      return k ?? null;
    }
    case 'orbit': {
      const a = (end === 'start' ? shot.fromDeg : shot.toDeg) * RAD;
      return [shot.radius * Math.sin(a), shot.height, shot.radius * Math.cos(a)];
    }
    case 'fixed':
    case 'world':
    case 'view':
      return null;
  }
}

/** Whether a camera move keeps its horizon straight. */
const keepsLevel = (shot: Shot): boolean =>
  (shot.kind === 'orbit' || shot.kind === 'path') && shot.level === true;

/**
 * A glide from the end of one move to the start of the next, looking where the next one looks. It is
 * level when both moves are; otherwise it rides with the aircraft.
 */
export function blendShot(from: Shot, to: Shot, durationSec: number): Shot | null {
  const a = endPoint(from, 'end');
  const b = endPoint(to, 'start');
  if (!a || !b || durationSec <= 0) return null;
  const look = to.kind === 'view' ? undefined : to.look;
  return {
    kind: 'path',
    durationSec: clamp(durationSec, LIMITS.shotMinSec, LIMITS.shotMaxSec),
    ease: 'inOut',
    keys: [point(a), point(b)],
    ...(keepsLevel(from) && keepsLevel(to) ? { level: true } : {}),
    ...(look === undefined ? {} : { look }),
  };
}

/** Where every step can play: the takes' conditions together, or why they never meet. */
export function combinedWhen(takes: readonly Take[]): { when: TakeWhen } | { error: string } {
  let onGround: boolean | undefined;
  let min: number | undefined;
  let max: number | undefined;
  let models: string[] | undefined;
  for (const t of takes) {
    const w = t.when;
    if (w.onGround !== undefined) {
      if (onGround !== undefined && onGround !== w.onGround)
        return {
          error: 'These takes never play together: one is for the ground, one for the air.',
        };
      onGround = w.onGround;
    }
    if (w.minGroundSpeedKt !== undefined) min = Math.max(min ?? 0, w.minGroundSpeedKt);
    if (w.maxGroundSpeedKt !== undefined) max = Math.min(max ?? Infinity, w.maxGroundSpeedKt);
    if (w.aircraft) {
      const these = w.aircraft.map(aircraftModel);
      models = models ? models.filter((m) => these.includes(m)) : these;
      if (models.length === 0)
        return { error: 'These takes never play together: they are for different aircraft.' };
    }
  }
  if (min !== undefined && max !== undefined && min > max)
    return { error: 'These takes never play together: their speeds don’t meet.' };
  return {
    when: {
      ...(onGround === undefined ? {} : { onGround }),
      ...(min === undefined ? {} : { minGroundSpeedKt: min }),
      ...(max === undefined ? {} : { maxGroundSpeedKt: max }),
      ...(models === undefined ? {} : { aircraft: models }),
    },
  };
}

/**
 * How the sequence adapts to other aircraft: as its camera takes do. Takes that keep their
 * metres whatever the aircraft (`none`) make a sequence that keeps them too; they can't share one
 * with takes that scale.
 */
export function sequenceScale(
  steps: readonly SequenceStep[],
): { scaleBy: TakeFit['scaleBy'] } | { error: string } {
  const kinds = new Set(
    steps.flatMap((s) =>
      s.kind === 'take' && s.take.shots.some((shot) => shot.kind !== 'view')
        ? [s.take.fit.scaleBy]
        : [],
    ),
  );
  if (kinds.has('none')) {
    return kinds.size === 1
      ? { scaleBy: 'none' }
      : {
          error:
            'These takes never play together: one keeps its distances on every aircraft, one scales.',
        };
  }
  return { scaleBy: kinds.size === 1 && kinds.has('length') ? 'length' : 'wingspan' };
}

/** The sequence as one take, or why it can't be one. */
export function buildSequence(input: SequenceInput): SequenceResult {
  const { steps, holdSec, blendSec } = input;
  if (steps.length === 0) return { ok: false, error: 'Add a view or a take first.' };
  const size = shapeSize(input.aircraft);
  // Unknown aircraft: the steps are copied onto the size the sequence records.
  const to = input.aircraft ?? size;
  const scaled = sequenceScale(steps);
  if ('error' in scaled) return { ok: false, error: scaled.error };
  const shots: Shot[] = [];
  let unnamedView = false;
  for (const step of steps) {
    const next =
      step.kind === 'view'
        ? [
            {
              kind: 'view' as const,
              durationSec: clamp(step.durationSec, LIMITS.shotMinSec, LIMITS.shotMaxSec),
              view: { ...step.view },
            },
          ]
        : refitShots(step.take, to, holdSec);
    if (step.kind === 'view' && step.view.role === undefined) unnamedView = true;
    if (
      step.kind === 'take' &&
      step.take.shots.some((s) => s.kind === 'view' && s.view.role === undefined)
    )
      unnamedView = true;
    const last = shots[shots.length - 1];
    const first = next[0];
    const blend = last && first ? blendShot(last, first, blendSec) : null;
    if (blend) shots.push(blend);
    shots.push(...next);
  }
  if (shots.length > LIMITS.shotsPerTake)
    return {
      ok: false,
      error: `Too long: a take holds ${String(LIMITS.shotsPerTake)} shots at most.`,
    };
  const together = combinedWhen(steps.flatMap((s) => (s.kind === 'take' ? [s.take] : [])));
  if ('error' in together) return { ok: false, error: together.error };
  const model = aircraftModel(input.model ?? '');
  // A view known only by its number is this aircraft's: keep the sequence to its type.
  const when: TakeWhen =
    unnamedView && model !== '' && together.when.aircraft === undefined
      ? { ...together.when, aircraft: [model] }
      : together.when;
  const take: Take = {
    format: TAKE_FORMAT,
    version: FORMAT_VERSION,
    id: input.id,
    title: input.title.trim().slice(0, LIMITS.titleLength) || 'Sequence',
    description: `${String(steps.length)} steps`,
    tags: ['sequence'],
    when,
    fit: {
      wingspanM: size.wingspanM,
      lengthM: size.lengthM,
      noseM: size.noseM,
      scaleBy: scaled.scaleBy,
      ...(size.points ? { points: size.points } : {}),
    },
    shots,
  };
  return { ok: true, take };
}
