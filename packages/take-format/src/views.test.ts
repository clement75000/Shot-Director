import { describe, expect, it } from 'vitest';
import { parseDocument, serializeDocument } from './document.ts';
import { createRun } from './evaluator.ts';
import type { Pose } from './geometry.ts';
import { PRESET_BY_ID } from './presets.ts';
import { shapeSize } from './templates.ts';
import type { Take, ViewMap } from './schema.ts';
import { decodeShareCode, encodeShareCode } from './share-code.ts';
import {
  BUILT_IN_VIEW_MAPS,
  cameraName,
  readCamerasCfg,
  resolveRoles,
  standInShot,
  viewMapFor,
  viewMapKey,
  viewOfRole,
  viewsFile,
  viewsFromCamerasCfg,
} from './views.ts';

const parked: Pose = {
  latitude: 48.7,
  longitude: 2.36,
  altitude: 100,
  altitudeAboveGround: 30,
  heading: 90,
  groundSpeedKt: 0,
};

const preset = (id: string): Take => {
  const take = PRESET_BY_ID.get(id);
  if (!take) throw new Error(id);
  return take;
};

const cfg = (
  defs: readonly (readonly [title: string, category: string, sub: string, x: number])[],
) =>
  defs
    .map(
      ([title, category, sub, x], i) =>
        `[CAMERADEFINITION.${String(i)}]\r\nTitle = "${title}" ; a comment\r\nCategory = "${category}"\r\nSubCategory = "${sub}"\r\nInitialXyz = ${String(x)}, 1, -2\r\n`,
    )
    .join('\r\n');

const A310_CFG = cfg([
  ['Pilot', 'Cockpit', 'Pilot', 0],
  ['ClosePilot', 'Cockpit', 'Pilot', 0],
  ['PFD', 'Cockpit', 'Instrument', 0],
  ['LandingPilot', 'Cockpit', 'Pilot', 0],
  ['CoPilot', 'Cockpit', 'Pilot', 1],
  ['FixedOnPlane_Tail', 'FixedOnPlane', 'Exterior', 0],
  ['FixedOnPlane_WingLeft', 'FixedOnPlane', 'Exterior', -22.8],
  ['FixedOnPlane_Flaps', 'FixedOnPlane', 'Exterior', -2.7],
  ['FixedOnPlane_Engine', 'FixedOnPlane', 'Exterior', 2.67],
  ['FixedOnPlane_Porthole01', 'FixedOnPlane', 'Exterior', 1.9],
  ['FixedOnPlane_Porthole02', 'FixedOnPlane', 'Exterior', -2.16],
  ['Right Above Wing [16]', 'FixedOnPlane', 'Exterior', 1.7],
]);

describe('cameras.cfg', () => {
  it('reads camera definitions in the order of their numbers', () => {
    const defs = readCamerasCfg(
      '[CAMERADEFINITION.1]\nTitle="B"\nCategory="FixedOnPlane"\n[CAMERADEFINITION.0]\nTitle="A"\nCategory="Cockpit"\nSubCategory="Pilot"\n[OTHER]\nTitle="C"',
    );
    expect(defs.map((d) => d.title)).toEqual(['A', 'B']);
    expect(defs[0]?.subCategory).toBe('pilot');
  });

  it('numbers views as the simulator does, and names what they show', () => {
    const views = viewsFromCamerasCfg(A310_CFG);
    expect(views).toEqual([
      { name: 'Pilot', type: 'pilot', index: 1, role: 'captain' },
      { name: 'Close pilot', type: 'pilot', index: 2 },
      { name: 'Landing pilot', type: 'pilot', index: 3 },
      { name: 'Copilot', type: 'pilot', index: 4, role: 'first-officer' },
      { name: 'Tail', type: 'fixed', index: 0, role: 'tail' },
      { name: 'Wing left', type: 'fixed', index: 1, role: 'wing-left' },
      { name: 'Flaps', type: 'fixed', index: 2 },
      { name: 'Engine', type: 'fixed', index: 3, role: 'engine-right' },
      // Porthole 01 is the right window on the A310 (checked on screen).
      { name: 'Porthole 01', type: 'fixed', index: 4, role: 'window-right' },
      { name: 'Porthole 02', type: 'fixed', index: 5, role: 'window-left' },
      // A second right window: the role went to the first.
      { name: 'Right above wing', type: 'fixed', index: 6 },
    ]);
  });

  it('reads camera titles as a player would', () => {
    expect(cameraName('FixedOnPlane_DeiceWing')).toBe('Deice wing');
    expect(cameraName('FixedCam_Left_Wing')).toBe('Left wing');
    expect(cameraName('Left External Engine [13]')).toBe('Left external engine');
    expect(cameraName('CoPilot Camera')).toBe('Copilot camera');
  });
});

describe('built-in view maps', () => {
  it('hold the A310’s views as found live', () => {
    const a310 = viewMapFor({ model: 'ATCCOM.AC_MODEL A310', fixedViews: 13 }, []);
    const at = (role: Parameters<typeof viewOfRole>[1]) => {
      const v = viewOfRole(a310, role);
      return v && `${v.type} ${String(v.index)}`;
    };
    expect(at('captain')).toBe('pilot 1');
    expect(at('first-officer')).toBe('pilot 4');
    expect(at('tail')).toBe('fixed 0');
    expect(at('wing-left')).toBe('fixed 1');
    expect(at('wing-right')).toBe('fixed 2');
    expect(at('belly')).toBe('fixed 3');
    expect(at('engine-right')).toBe('fixed 9');
    expect(at('window-right')).toBe('fixed 11');
    expect(at('window-left')).toBe('fixed 12');
  });

  it('find a type the simulator names in the player’s language', () => {
    // `ATC MODEL` of the C208 as read live: "CARAVAN" (English); the code itself never comes.
    for (const model of ['CARAVAN', 'キャラバン', 'C208']) {
      const map = viewMapFor({ model, fixedViews: 13 }, []);
      expect(map?.views.find((v) => v.role === 'captain')?.name).toBe('Pilot');
    }
    expect(viewMapFor({ model: 'Skyhawk' }, [])).toBeDefined();
  });

  it('tell two aircraft of one type apart by their fixed views', () => {
    const fbw = viewMapFor({ model: 'A20N', fixedViews: 19 }, []);
    const asobo = viewMapFor({ model: 'A20N', fixedViews: 13 }, []);
    expect(viewOfRole(fbw, 'window-left')?.index).toBe(14);
    expect(viewOfRole(asobo, 'window-left')?.index).toBe(11);
    // Cameras nobody mapped: no built-in map rather than the wrong one.
    expect(viewMapFor({ model: 'A20N', fixedViews: 7 }, [])).toBeUndefined();
    expect(viewMapFor({ model: 'A20N' }, [])).toBeDefined();
  });

  it('are valid view maps', () => {
    for (const map of BUILT_IN_VIEW_MAPS) {
      const file = viewsFile([{ model: map.model, views: [...map.views] }]);
      expect(parseDocument(serializeDocument(file)).ok).toBe(true);
    }
  });
});

describe('viewMapFor', () => {
  const mine: ViewMap = {
    model: 'A310',
    views: [{ name: 'Cabin', type: 'fixed', index: 12, role: 'window-right' }],
  };
  const livery: ViewMap = {
    title: 'A310-300 White Livery',
    views: [{ name: 'Seat', type: 'fixed', index: 11, role: 'window-right' }],
  };

  it('prefers the player’s map for the title, then for the type, then the built-in one', () => {
    const flown = { model: 'A310', title: 'A310-300 White Livery', fixedViews: 13 };
    expect(viewOfRole(viewMapFor(flown, [mine, livery]), 'window-right')?.name).toBe('Seat');
    expect(
      viewOfRole(viewMapFor({ ...flown, title: 'Other' }, [mine, livery]), 'window-right')?.name,
    ).toBe('Cabin');
    expect(viewOfRole(viewMapFor(flown, []), 'window-right')?.index).toBe(11);
    expect(viewMapFor({ model: 'ZZZZ' }, [])).toBeUndefined();
  });

  it('keys maps like fit profiles', () => {
    expect(viewMapKey(mine)).toBe('model:A310');
    expect(viewMapKey(livery)).toBe('title:A310-300 White Livery');
  });
});

describe('resolveRoles', () => {
  const size = { wingspanM: 11, lengthM: 8.3, noseM: 2.2 };
  const seats = preset('seats-and-windows');
  const cams = preset('exterior-cams');

  it('plays the flown aircraft’s view of each role', () => {
    const played = resolveRoles(seats, { model: 'A310', fixedViews: 13 }, [], size);
    expect(
      played.shots.map((s) =>
        s.kind === 'view' ? `${s.view.type} ${String(s.view.index)}` : s.kind,
      ),
    ).toEqual(['pilot 1', 'pilot 4', 'fixed 11', 'fixed 12', 'pilot 1']);
  });

  it('stands in for the views an aircraft does not have', () => {
    const played = resolveRoles(cams, { model: 'ZZZZ' }, [], size);
    expect(played.shots.every((s) => s.kind === 'path')).toBe(true);
    // Placed on the flown aircraft: the take's fit brings it back there, to the centimetre.
    const run = createRun(played, { aircraft: size, holdSec: 6 });
    const frame = run.frame(1, parked);
    const want = standInShot('tail', size, 6);
    const at = frame?.kind === 'camera' ? frame.position : [0, 0, 0];
    const key = want.kind === 'path' ? (want.keys[0] ?? [0, 0, 0]) : [0, 0, 0];
    at.forEach((c, i) => {
      expect(c).toBeCloseTo(key[i] ?? 0, 1);
    });
    // The seats stay seats: every aircraft has a pilot view.
    const seated = resolveRoles(seats, { model: 'ZZZZ' }, [], size);
    expect(seated.shots[1]).toEqual({
      kind: 'view',
      durationSec: 6,
      view: { type: 'pilot', index: 1, role: 'first-officer' },
    });
  });

  it('places stand-ins where the module plays them before it knows the nose', () => {
    // No nose: the module fits with no shift, and the stand-in still lands on the estimate.
    const noNose = { wingspanM: 11, lengthM: 8.3 };
    const played = resolveRoles(cams, { model: 'ZZZZ' }, [], noNose);
    const frame = createRun(played, { aircraft: noNose, holdSec: 6 }).frame(1, parked);
    const want = standInShot('tail', shapeSize(noNose), 6);
    const at = frame?.kind === 'camera' ? frame.position : [0, 0, 0];
    const key = want.kind === 'path' ? (want.keys[0] ?? [0, 0, 0]) : [0, 0, 0];
    at.forEach((c, i) => {
      expect(c).toBeCloseTo(key[i] ?? 0, 1);
    });
  });

  it('places stand-ins on the flown aircraft when the take does not scale', () => {
    const fixedScale: Take = { ...cams, fit: { ...cams.fit, scaleBy: 'none' } };
    const played = resolveRoles(fixedScale, { model: 'ZZZZ' }, [], size);
    expect(played.shots[0]).toEqual(standInShot('tail', size, 6));
  });

  it('plays a take bound to the type as written when its map lacks the role', () => {
    const bound: Take = { ...cams, when: { aircraft: ['ZZZZ'] } };
    expect(resolveRoles(bound, { model: 'ZZZZ' }, [], size).shots).toEqual(cams.shots);
  });

  it('leaves takes without roles alone', () => {
    const orbit = preset('gate-orbit');
    expect(resolveRoles(orbit, { model: 'ZZZZ' }, [], size)).toBe(orbit);
  });

  it('puts every stand-in on its side of the aircraft', () => {
    const at = (role: Parameters<typeof standInShot>[0]) => {
      const shot = standInShot(role, { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5 }, 6);
      return shot.kind === 'path' ? (shot.keys[0] ?? [0, 0, 0]) : [0, 0, 0];
    };
    for (const side of ['window', 'wing', 'engine'] as const) {
      expect(at(`${side}-left`)[0]).toBeLessThan(0);
      expect(at(`${side}-right`)[0]).toBeGreaterThan(0);
    }
    expect(at('tail')[2]).toBeLessThan(-15);
    expect(at('belly')[1]).toBeLessThan(0);
  });
});

describe('view maps files', () => {
  it('round-trip through files and share codes', () => {
    const file = viewsFile([
      {
        model: 'A310',
        views: [{ name: 'Left window', type: 'fixed', index: 12, role: 'window-left' }],
      },
    ]);
    expect(file.title).toBe('A310 views');
    const parsed = parseDocument(serializeDocument(file));
    expect(parsed.ok && parsed.value.kind === 'views' && parsed.value.views).toEqual(file);
    const decoded = decodeShareCode(encodeShareCode(file));
    expect(decoded.ok && decoded.value.kind).toBe('views');
  });

  it('refuse a map for no aircraft, or an unknown role', () => {
    const noAircraft = {
      ...viewsFile([{ model: 'A310', views: [{ name: 'A', type: 'fixed', index: 1 }] }]),
    };
    const bad = JSON.stringify(noAircraft).replace('"model":"A310",', '');
    expect(parseDocument(bad).ok).toBe(false);
    const badRole = JSON.stringify(noAircraft).replace('"index":1', '"index":1,"role":"cabin"');
    expect(parseDocument(badRole).ok).toBe(false);
  });
});
