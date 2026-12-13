import { DEFAULT_MAX_DISTANCE_M } from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import { FAKE_AIRCRAFT } from '../fake-bridge.ts';
import type { Status } from '../protocol.ts';
import { memoryStore } from '../storage.ts';
import { RINGS_KEY, aircraftKey, clampRing, ringFor, savedRings, withRing } from './rings.ts';

const status = (aircraft: Status['aircraft']): Status => ({
  v: 1,
  module: 'test',
  sim: { connected: true },
  aircraft,
  playing: null,
  last: null,
});

describe('LOD rings', () => {
  it('key an aircraft by its type, or its title when it has none', () => {
    expect(
      aircraftKey(status({ ...FAKE_AIRCRAFT.parked, model: 'TT:ATCCOM.AC_MODEL_A20N.0.text' })),
    ).toBe('model:A20N');
    expect(aircraftKey(status(FAKE_AIRCRAFT.parked))).toBe('title:FlyByWire A320neo');
    expect(aircraftKey(status({ ...FAKE_AIRCRAFT.parked, title: ' ' }))).toBeNull();
    expect(aircraftKey(status(null))).toBeNull();
    expect(aircraftKey(null)).toBeNull();
  });

  it('stay in range, on their step, and forget the default', () => {
    expect(clampRing(3)).toBe(20);
    expect(clampRing(999)).toBe(200);
    expect(clampRing(62)).toBe(60);
    const set = withRing({}, 'model:A20N', 72);
    expect(set).toEqual({ 'model:A20N': 70 });
    expect(ringFor(set, 'model:A20N')).toBe(70);
    expect(ringFor(set, 'model:C172')).toBe(DEFAULT_MAX_DISTANCE_M);
    expect(ringFor(set, null)).toBe(DEFAULT_MAX_DISTANCE_M);
    expect(withRing(set, 'model:A20N', DEFAULT_MAX_DISTANCE_M)).toEqual({});
  });

  it('are kept between sessions, and bad values are dropped', () => {
    const store = memoryStore();
    const saved = savedRings(store);
    expect(saved.load()).toEqual({});
    saved.save({});
    expect(store.get(RINGS_KEY)).toBeNull();
    saved.save({ 'model:A20N': 70 });
    expect(savedRings(store).load()).toEqual({ 'model:A20N': 70 });
    store.set(RINGS_KEY, '{"v":1,"rings":{"model:B738":1000,"x":"far"}}');
    expect(savedRings(store).load()).toEqual({});
    store.set(RINGS_KEY, '{"v":1,"rings":{"model:B738":1000}}');
    expect(savedRings(store).load()).toEqual({ 'model:B738': 200 });
    store.set(RINGS_KEY, 'not json');
    expect(savedRings(store).load()).toEqual({});
  });
});
