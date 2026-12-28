import { BUILT_IN_TAKES } from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import { memoryStore } from '../storage.ts';
import {
  CUES_KEY,
  STARTERS,
  TRIGGER_ORDER,
  cueEntry,
  savedCues,
  suitsTrigger,
  triggerText,
} from './cues.ts';
import { TRIGGERS } from '../protocol.ts';
import { BUILT_IN_ENTRIES } from './library.ts';

describe('cues', () => {
  it('offers every trigger, each with takes that can play then', () => {
    expect([...TRIGGER_ORDER].sort()).toEqual([...TRIGGERS].sort());
    for (const on of TRIGGERS)
      expect(BUILT_IN_TAKES.filter((t) => suitsTrigger(on, t)).length, on).toBeGreaterThan(3);
  });

  it('starts from lists whose takes exist, named as they are, and suit their triggers', () => {
    for (const { cues } of STARTERS) {
      for (const c of cues) {
        const e = cueEntry(c, BUILT_IN_ENTRIES);
        expect(e?.take.title).toBe(c.title);
        expect(e && suitsTrigger(c.on, e.take)).toBe(true);
      }
    }
  });

  it('keeps the list, and reads damaged ones as empty', () => {
    const store = memoryStore();
    const cues = STARTERS[0]!.cues;
    savedCues(store).save(cues);
    expect(savedCues(store).load()).toEqual(cues);
    store.set(CUES_KEY, '{"v":1,"cues":[{"on":"nope"}]}');
    expect(savedCues(store).load()).toEqual([]);
    store.set(CUES_KEY, '{');
    expect(savedCues(store).load()).toEqual([]);
  });

  it('names a height with its thousands', () => {
    expect(triggerText({ on: 'climb', heightFt: 1000 })).toBe('Climbing through 1,000 ft');
    expect(triggerText({ on: 'descend', heightFt: 500 })).toBe('Descending through 500 ft');
    expect(triggerText({ on: 'climb', heightFt: 10000 })).toBe('Climbing through 10,000 ft');
  });
});
