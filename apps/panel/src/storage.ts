/**
 * Where the panel keeps the player's takes between sessions. In the simulator that is the sim's
 * DataStorage (/JS/dataStorage.js, loaded by ShotDirector.html): string values that survive
 * restarts, the store aircraft instruments use for their settings. In the browser preview it is
 * localStorage, and in tests a plain map.
 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

type Call = (...args: string[]) => unknown;

/** A function the sim's scripts define on the page, or `null` when it is not there. */
function pageFunction(scope: object, name: string): Call | null {
  const value: unknown = Reflect.get(scope, name);
  if (typeof value !== 'function') return null;
  return (...args) => {
    const out: unknown = Reflect.apply(value, scope, args);
    return out;
  };
}

export function memoryStore(initial: Readonly<Record<string, string>> = {}): KeyValueStore {
  const values = new Map(Object.entries(initial));
  return {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      values.set(key, value);
    },
    remove: (key) => {
      values.delete(key);
    },
  };
}

/** The sim's DataStorage, or `null` outside the simulator. */
export function simStore(scope: object = globalThis): KeyValueStore | null {
  const get = pageFunction(scope, 'GetStoredData');
  const set = pageFunction(scope, 'SetStoredData');
  const remove = pageFunction(scope, 'DeleteStoredData');
  if (!get || !set) return null;
  return {
    get: (key) => {
      const value = get(key);
      // DataStorage answers an empty string (or nothing) for a key it does not hold.
      return typeof value === 'string' && value !== '' ? value : null;
    },
    set: (key, value) => {
      set(key, value);
    },
    remove: (key) => {
      if (remove) remove(key);
      else set(key, '');
    },
  };
}

export function browserStore(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): KeyValueStore {
  return {
    get: (key) => storage.getItem(key),
    set: (key, value) => {
      storage.setItem(key, value);
    },
    remove: (key) => {
      storage.removeItem(key);
    },
  };
}
