import { PRESETS, PRESET_BY_ID, type Take } from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import type { Status } from '../protocol.ts';
import {
  availability,
  emptyReason,
  endMessage,
  entry,
  fitLabel,
  formatSeconds,
  entriesForAircraft,
  groupEntries,
  importMessage,
  groupOf,
  mergeImported,
  takeLength,
} from './library.ts';

const status = (aircraft: Status['aircraft'], connected = true): Status => ({
  v: 1,
  module: '0.1.0',
  sim: { connected },
  aircraft,
  playing: null,
  last: null,
});
const a320 = { title: 'A320', model: 'A20N', wingspanM: 35.8 };
const parked = status({ ...a320, onGround: true, groundSpeedKt: 0 });
const flying = status({ ...a320, onGround: false, groundSpeedKt: 250 });
const preset = (id: string): Take => PRESET_BY_ID.get(id)!;
/** A take someone made for the A320 family only (no built-in take is bound to aircraft types). */
const bound: Take = {
  ...preset('gate-orbit'),
  id: 'a320-engine',
  title: 'Engine',
  when: { onGround: true, aircraft: ['A19N', 'A20N', 'A21N', 'A319', 'A320', 'A321'] },
};

const ct = status({
  title: 'FlightDesignCT Asobo',
  model: 'FDCT',
  wingspanM: 8.5,
  onGround: true,
  groundSpeedKt: 0,
});

describe('emptyReason', () => {
  it('says why "Fits now" is empty: no simulator, no flight, or nothing fits', () => {
    expect(emptyReason(null, true)).toBe('no-sim');
    expect(emptyReason(status(null, false), true)).toBe('no-sim');
    expect(emptyReason(status(null), true)).toBe('no-flight');
    expect(emptyReason(parked, true)).toBe('nothing-fits');
    expect(emptyReason(parked, false)).toBe('no-takes');
    expect(emptyReason(null, false)).toBe('no-takes');
  });
});

describe('availability', () => {
  it('waits for the module, the simulator and a flight', () => {
    expect(availability(preset('gate-orbit'), null)).toEqual({
      playable: false,
      reason: 'Waiting for the Shot Director module.',
    });
    expect(availability(preset('gate-orbit'), status(null, false))).toEqual({
      playable: false,
      reason: 'Waiting for the simulator.',
    });
    expect(availability(preset('gate-orbit'), status(null))).toEqual({
      playable: false,
      reason: 'Load a flight first.',
    });
  });

  it('follows what the aircraft is doing', () => {
    expect(availability(preset('gate-orbit'), parked)).toEqual({ playable: true });
    expect(availability(preset('gate-orbit'), flying)).toEqual({
      playable: false,
      reason: 'Only on the ground.',
    });
  });

  it('greys out a take bound to other aircraft, should one be played', () => {
    expect(availability(bound, parked)).toEqual({ playable: true });
    expect(availability(bound, ct)).toEqual({
      playable: false,
      reason: 'Only for the A19N, A20N, A21N, A319, A320, A321.',
    });
    expect(availability(preset('gate-orbit'), ct)).toEqual({ playable: true });
  });
});

describe('takes for other aircraft', () => {
  const entries = [...PRESETS, bound].map((t) => entry('preset', t));
  const ids = (s: Status | null) => entriesForAircraft(entries, s).map((e) => e.take.id);

  it('are not listed at all', () => {
    expect(ids(parked)).toHaveLength(PRESETS.length + 1);
    expect(ids(ct)).not.toContain('a320-engine');
    // The built-in takes are built for any aircraft.
    expect(ids(ct)).toContain('engine');
    // Views by role play on any aircraft: its own views, or stand-ins.
    expect(ids(ct)).toContain('seats-and-windows');
    expect(ids(ct)).toContain('gate-orbit');
    const listed = groupEntries(entries, ct, false).flatMap((g) => g.entries.map((e) => e.take.id));
    expect(listed).toEqual(ids(ct));
    // Before the aircraft is known, only takes for any aircraft.
    expect(ids(null)).toEqual(ids(ct));
  });

  it('are said to be imported but kept for their aircraft', () => {
    const engine = bound;
    expect(importMessage([preset('gate-orbit')], 'FDCT')).toBe('Added “Gate orbit”.');
    expect(importMessage([engine], 'A20N')).toBe('Added “Engine”.');
    expect(importMessage([engine], 'FDCT')).toBe(
      'Added “Engine”. It is for other aircraft: shown when you fly one.',
    );
    expect(importMessage([engine, preset('gate-orbit')], 'FDCT')).toBe(
      'Added 2 takes. 1 of them is for other aircraft: shown when you fly one.',
    );
  });
});

describe('groups', () => {
  it('sorts takes by where they work, keeping only playable ones when asked', () => {
    expect(groupOf(preset('gate-orbit'))).toBe('ground');
    expect(groupOf(preset('high-orbit'))).toBe('air');
    expect(groupOf(preset('seats-and-windows'))).toBe('anywhere');
    const entries = PRESETS.map((t) => entry('preset', t));
    const all = groupEntries(entries, parked, false);
    expect(all.map((g) => g.group)).toEqual(['ground', 'air', 'anywhere']);
    const now = groupEntries(entries, flying, true);
    expect(now.map((g) => g.group)).toEqual(['air', 'anywhere']);
  });
});

describe('mergeImported', () => {
  it('adds takes and replaces one imported again, never a preset', () => {
    const base = [entry('preset', preset('gate-orbit'))];
    const once = mergeImported(base, [{ ...preset('gate-orbit'), title: 'Mine' }]);
    expect(once.map((e) => e.key)).toEqual(['preset:gate-orbit', 'imported:gate-orbit']);
    const twice = mergeImported(once, [{ ...preset('gate-orbit'), title: 'Mine v2' }]);
    expect(twice).toHaveLength(2);
    expect(twice[1]?.take.title).toBe('Mine v2');
  });
});

describe('formatting', () => {
  it('formats lengths', () => {
    expect(formatSeconds(0)).toBe('0:00');
    expect(formatSeconds(24)).toBe('0:24');
    expect(formatSeconds(65.4)).toBe('1:05');
    expect(formatSeconds(-3)).toBe('0:00');
    expect(takeLength(preset('fixed-cuts'), 3)).toBe('0:21');
  });

  it('shows the scale only when the take adapts noticeably', () => {
    expect(fitLabel(preset('gate-orbit'), parked)).toBeNull();
    expect(
      fitLabel(
        preset('gate-orbit'),
        status({ title: 'C172', onGround: true, groundSpeedKt: 0, wingspanM: 11 }),
      ),
    ).toBe('×0.31');
    expect(
      fitLabel(
        preset('gate-orbit'),
        status({ title: '?', onGround: true, groundSpeedKt: 0, wingspanM: 0 }),
      ),
    ).toBeNull();
    expect(fitLabel(preset('gate-orbit'), null)).toBeNull();
  });

  it('explains only the endings that need it', () => {
    expect(endMessage('finished')).toBeNull();
    expect(endMessage('stopped')).toBeNull();
    expect(endMessage('replaced')).toBeNull();
    expect(endMessage('viewPicked')).toBe('Stopped: you picked another view.');
    expect(endMessage('notShown')).toContain('menu or the replay');
    expect(endMessage('error', 'Boom')).toBe('Boom');
    expect(endMessage('error')).toContain('went wrong');
    expect(endMessage('outOfRing')).toContain('without passing it');
    expect(endMessage('tooClose')).toContain('came up to the camera');
    expect(endMessage('outOfRange')).toContain('too far from the camera');
  });
});
