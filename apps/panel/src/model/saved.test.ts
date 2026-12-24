import { PRESET_BY_ID, type Take } from '@shot-director/take-format';
import { describe, expect, it, vi } from 'vitest';
import { browserStore, memoryStore, simStore, type KeyValueStore } from '../storage.ts';
import { entry, type LibraryEntry } from './library.ts';
import { ENTRY_PREFIX, INDEX_KEY, savedLibrary } from './saved.ts';

const preset = (id: string): Take => {
  const take = PRESET_BY_ID.get(id);
  if (!take) throw new Error(`no preset ${id}`);
  return take;
};

const mine = (id: string): LibraryEntry =>
  entry(
    'mine',
    { ...preset('gate-orbit'), id, title: `Mine ${id}` },
    {
      template: 'orbit',
      values: { side: 'right', sliders: { distance: 30 } },
    },
  );

/** A store that counts its writes. */
function countingStore(): KeyValueStore & { writes: string[] } {
  const inner = memoryStore();
  const writes: string[] = [];
  return {
    writes,
    get: (key) => inner.get(key),
    set: (key, value) => {
      writes.push(key);
      inner.set(key, value);
    },
    remove: (key) => {
      writes.push(`-${key}`);
      inner.remove(key);
    },
    onReady: (callback) => inner.onReady(callback),
  };
}

describe('savedLibrary', () => {
  it('keeps the player’s and imported takes, in order, with how they were shaped', () => {
    const store = memoryStore();
    const imported = entry('imported', preset('high-orbit'));
    savedLibrary(store).save([entry('preset', preset('walk-around')), mine('a'), imported]);
    const loaded = savedLibrary(store).load();
    expect(loaded).toEqual([mine('a'), imported]);
  });

  it('keeps whether a shaped take stays level, and reads those saved before the choice', () => {
    const store = memoryStore();
    const values = { side: 'left', level: true, sliders: { distance: 30 } } as const;
    const level = entry('mine', preset('gate-orbit'), { template: 'orbit', values });
    savedLibrary(store).save([level, mine('before')]);
    const loaded = savedLibrary(store).load();
    expect(loaded[0]?.shape?.values).toEqual(values);
    expect(loaded[1]?.shape?.values).not.toHaveProperty('level');
  });

  it('keeps how a sequence was made, step by step', () => {
    const store = memoryStore();
    const sequence = entry(
      'mine',
      { ...preset('gate-orbit'), id: 'seq', title: 'Boarding' },
      undefined,
      {
        blendSec: 2,
        steps: [
          {
            label: 'Captain',
            step: {
              kind: 'view',
              name: 'Captain',
              view: { type: 'pilot', index: 1, role: 'captain' },
              durationSec: 5,
            },
          },
          { label: 'Gate orbit', step: { kind: 'take', take: preset('gate-orbit') } },
        ],
      },
    );
    savedLibrary(store).save([sequence]);
    expect(savedLibrary(store).load()).toEqual([sequence]);
  });

  it('keeps a sequence whose steps no longer read, without its steps', () => {
    const store = memoryStore();
    savedLibrary(store).save([
      entry('mine', { ...preset('gate-orbit'), id: 'seq' }, undefined, {
        blendSec: 0,
        steps: [{ label: 'Gate orbit', step: { kind: 'take', take: preset('gate-orbit') } }],
      }),
    ]);
    const key = `${ENTRY_PREFIX}mine:seq`;
    // Spoil the step's take (written last), not the sequence's own.
    const text = store.get(key) ?? '';
    const at = text.lastIndexOf('"format":"shot-director/take"');
    store.set(key, `${text.slice(0, at)}"format":"x"${text.slice(text.indexOf(',', at))}`);
    const loaded = savedLibrary(store).load();
    expect(loaded.map((e) => e.take.id)).toEqual(['seq']);
    expect(loaded[0]?.sequence).toBeUndefined();
  });

  it('writes only what changed, and forgets removed takes', () => {
    const store = countingStore();
    const library = savedLibrary(store);
    library.save([mine('a'), mine('b')]);
    expect(store.writes).toEqual([`${ENTRY_PREFIX}mine:a`, `${ENTRY_PREFIX}mine:b`, INDEX_KEY]);
    store.writes.length = 0;
    library.save([mine('a'), mine('b')]);
    expect(store.writes).toEqual([]);
    library.save([mine('b')]);
    expect(store.writes).toEqual([`-${ENTRY_PREFIX}mine:a`, INDEX_KEY]);
    expect(
      savedLibrary(store)
        .load()
        .map((e) => e.key),
    ).toEqual(['mine:b']);
  });

  it('skips what no longer reads, and starts empty without an index', () => {
    expect(savedLibrary(memoryStore()).load()).toEqual([]);
    const store = memoryStore({
      [INDEX_KEY]: JSON.stringify({ v: 1, keys: ['mine:x', 'mine:y', 'mine:z', 'mine:gone'] }),
      [`${ENTRY_PREFIX}mine:x`]: 'not json',
      [`${ENTRY_PREFIX}mine:y`]: JSON.stringify({ source: 'mine', take: { format: 'nope' } }),
      [`${ENTRY_PREFIX}mine:z`]: JSON.stringify({
        source: 'mine',
        take: preset('gate-orbit'),
        shape: { template: 'unknown', side: 'left', sliders: {} },
      }),
    });
    const loaded = savedLibrary(store).load();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.shape).toBeUndefined();
    expect(savedLibrary(memoryStore({ [INDEX_KEY]: '{' })).load()).toEqual([]);
  });
});

describe('stores', () => {
  it('use the sim’s DataStorage when the page has it', () => {
    const data = new Map<string, string>();
    const page = {
      GetStoredData: vi.fn((key: string) => data.get(key) ?? ''),
      SetStoredData: vi.fn((key: string, value: string) => data.set(key, value)),
    };
    const store = simStore(page);
    expect(store).not.toBeNull();
    expect(store?.get('k')).toBeNull();
    store?.set('k', 'v');
    expect(store?.get('k')).toBe('v');
    // Without DeleteStoredData, a removed key is emptied, which reads as missing.
    store?.remove('k');
    expect(store?.get('k')).toBeNull();
    const deleted = vi.fn();
    simStore({ ...page, DeleteStoredData: deleted })?.remove('k');
    expect(deleted).toHaveBeenCalledWith('k');
  });

  it('wait for the sim to attach the page before reading', () => {
    vi.useFakeTimers();
    try {
      let attached = false;
      const listeners = new Map<string, () => void>();
      const doc = {
        addEventListener: (name: string, fn: () => void) => {
          listeners.set(name, fn);
        },
        removeEventListener: (name: string) => {
          listeners.delete(name);
        },
      };
      const page = {
        GetStoredData: () => (attached ? 'v' : null),
        SetStoredData: () => null,
        // As in the sim: it throws until the storage is bound (`datastorage` is not defined).
        GetDataStorage: () => {
          if (!attached) throw new ReferenceError("Can't find variable: datastorage");
          return {};
        },
      };
      const ready = vi.fn();
      const store = simStore(page, doc);
      store?.onReady(ready);
      vi.advanceTimersByTime(2000);
      expect(ready).not.toHaveBeenCalled();
      // The sim's own event…
      attached = true;
      listeners.get('dataStorageReady')?.();
      expect(ready).toHaveBeenCalledTimes(1);
      expect(listeners.size).toBe(0);
      vi.advanceTimersByTime(2000);
      expect(ready).toHaveBeenCalledTimes(1);
      // …or, if it came before anyone listened, the next look.
      attached = false;
      const late = vi.fn();
      store?.onReady(late);
      attached = true;
      vi.advanceTimersByTime(500);
      expect(late).toHaveBeenCalledTimes(1);
      // Ready already: at once. Cancelled: never.
      const now = vi.fn();
      store?.onReady(now);
      expect(now).toHaveBeenCalledTimes(1);
      attached = false;
      const cancelled = vi.fn();
      store?.onReady(cancelled)();
      attached = true;
      vi.advanceTimersByTime(2000);
      expect(cancelled).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('are missing outside the simulator', () => {
    expect(simStore({})).toBeNull();
  });

  it('wrap the browser’s storage', () => {
    const items = new Map<string, string>();
    const storage = {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => {
        items.set(k, v);
      },
      removeItem: (k: string) => {
        items.delete(k);
      },
    };
    const store = browserStore(storage);
    store.set('a', '1');
    expect(store.get('a')).toBe('1');
    store.remove('a');
    expect(store.get('a')).toBeNull();
  });
});
