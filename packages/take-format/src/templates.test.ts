import { describe, expect, it } from 'vitest';
import { createRun } from './evaluator.ts';
import { takeSchema } from './schema.ts';
import {
  DEFAULT_SHAPE_SIZE,
  TEMPLATES,
  TEMPLATE_BY_ID,
  initialValues,
  isTemplateId,
  shapeSize,
  shapeTake,
  snap,
  takeIdFrom,
  type ShapeValues,
  type Template,
} from './templates.ts';

const CESSNA = { wingspanM: 11, lengthM: 8.25, noseM: 2.37 };
const named = { id: 'shaped-1', title: 'My take' };

const template = (id: Parameters<typeof TEMPLATE_BY_ID.get>[0]): Template => {
  const t = TEMPLATE_BY_ID.get(id);
  if (!t) throw new Error(`no template ${id}`);
  return t;
};

const extremes = (t: Template, pick: 'min' | 'max'): ShapeValues => ({
  side: pick === 'min' ? 'left' : 'right',
  sliders: Object.fromEntries(t.sliders.map((s) => [s.id, s[pick]])),
});

describe('shape templates', () => {
  it('build valid takes at their starting values, smallest and largest, on any aircraft', () => {
    for (const t of TEMPLATES) {
      for (const size of [DEFAULT_SHAPE_SIZE, shapeSize(CESSNA), shapeSize({ wingspanM: 80 })]) {
        for (const values of [initialValues(t, size), extremes(t, 'min'), extremes(t, 'max')]) {
          const take = shapeTake(t, values, size, named);
          const parsed = takeSchema.safeParse(take);
          expect(parsed.success, `${t.id}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
          expect(take.fit).toEqual({ ...size, scaleBy: 'wingspan' });
        }
      }
    }
  });

  it('start from values sized to the aircraft', () => {
    const orbit = template('orbit');
    expect(initialValues(orbit, DEFAULT_SHAPE_SIZE).sliders).toEqual({
      distance: 41,
      height: 6,
      sweep: 180,
      duration: 20,
    });
    expect(initialValues(orbit, shapeSize(CESSNA)).sliders.distance).toBe(12);
  });

  it('orbit from behind round to the nose on the chosen side', () => {
    const orbit = template('orbit');
    const values = initialValues(orbit, DEFAULT_SHAPE_SIZE);
    const left = shapeTake(orbit, values, DEFAULT_SHAPE_SIZE, named).shots[0];
    const right = shapeTake(orbit, { ...values, side: 'right' }, DEFAULT_SHAPE_SIZE, named)
      .shots[0];
    expect(left).toMatchObject({ kind: 'orbit', fromDeg: -180, toDeg: -0, radius: 41 });
    expect(right).toMatchObject({ kind: 'orbit', fromDeg: 180, toDeg: 0 });
  });

  it('put the flyby camera on the chosen side', () => {
    const flyby = template('flyby');
    const values = initialValues(flyby, DEFAULT_SHAPE_SIZE);
    const xs = (side: 'left' | 'right') => {
      const shot = shapeTake(flyby, { ...values, side }, DEFAULT_SHAPE_SIZE, named).shots[0];
      return shot?.kind === 'path' ? shot.keys.map((k) => k[0]) : [];
    };
    expect(xs('left').every((x) => x < 0)).toBe(true);
    expect(xs('right').every((x) => x > 0)).toBe(true);
  });

  it('plays as shaped on the aircraft it was shaped on', () => {
    const size = shapeSize(CESSNA);
    const take = shapeTake(template('chase'), initialValues(template('chase'), size), size, named);
    expect(createRun(take, { aircraft: size }).fit).toEqual({ x: 1, y: 1, z: 1, shiftZ: 0 });
  });

  it('only lets the roadside camera work with the aircraft rolling', () => {
    const take = shapeTake(
      template('roadside'),
      initialValues(template('roadside'), DEFAULT_SHAPE_SIZE),
      DEFAULT_SHAPE_SIZE,
      named,
    );
    expect(take.when).toEqual({ onGround: true, minGroundSpeedKt: 3 });
  });

  it('snap values to their step and range, and fill in missing ones', () => {
    const orbit = template('orbit');
    const [distance, , sweep] = orbit.sliders;
    expect(snap(distance!, 40.6)).toBe(41);
    expect(snap(distance!, -10)).toBe(5);
    expect(snap(sweep!, 184)).toBe(180);
    const take = shapeTake(orbit, { side: 'left', sliders: {} }, DEFAULT_SHAPE_SIZE, named);
    expect(take.shots[0]).toMatchObject({ radius: 41, durationSec: 20 });
  });

  it('describe the take and fall back to the template title', () => {
    const orbit = template('orbit');
    const take = shapeTake(orbit, initialValues(orbit, DEFAULT_SHAPE_SIZE), DEFAULT_SHAPE_SIZE, {
      id: 'x',
      title: '   ',
    });
    expect(take.title).toBe('Orbit');
    expect(take.description).toBe('Orbit: 41 m out, 6 m up, 180°.');
    expect(take.tags).toEqual(['shaped', 'orbit']);
  });

  it('know their ids', () => {
    expect(isTemplateId('orbit')).toBe(true);
    expect(isTemplateId('walk')).toBe(false);
  });
});

describe('shapeSize', () => {
  it('uses the A320 until the aircraft is known', () => {
    expect(shapeSize(null)).toBe(DEFAULT_SHAPE_SIZE);
    expect(shapeSize({ wingspanM: 0 })).toBe(DEFAULT_SHAPE_SIZE);
  });

  it('estimates what the module does not say', () => {
    expect(shapeSize({ wingspanM: 20 })).toEqual({ wingspanM: 20, lengthM: 20, noseM: 9.3 });
    expect(shapeSize({ wingspanM: 500, lengthM: 0.2 })).toMatchObject({
      wingspanM: 120,
      lengthM: 1,
    });
  });
});

describe('takeIdFrom', () => {
  it('makes a valid id from any title', () => {
    expect(takeIdFrom('My Orbit #2', 36)).toBe('my-orbit-2-10');
    expect(takeIdFrom('!!!', 0)).toBe('take-0');
    expect(takeIdFrom('é'.repeat(80), 1)).toBe('take-1');
    const long = takeIdFrom('a'.repeat(100), Date.UTC(2026, 11, 13));
    expect(long.length).toBeLessThanOrEqual(64);
    expect(takeSchema.shape.id.safeParse(long).success).toBe(true);
  });
});
