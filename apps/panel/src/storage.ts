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
  /**
   * Calls `callback` once the store can be read (at once if it already can). Returns a function
   * that cancels the wait.
   */
  onReady(callback: () => void): () => void;
}

/** Where the sim announces its storage is ready (the page's document). */
export interface ReadyEvents {
  addEventListener(name: string, listener: () => void): void;
  removeEventListener(name: string, listener: () => void): void;
}

const ready = (callback: () => void): (() => void) => {
  callback();
  return () => undefined;
};

/** How often to look again for the sim's DataStorage, in case its ready event came early. */
const READY_POLL_MS = 500;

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
    onReady: ready,
  };
}

/**
 * The sim's DataStorage, or `null` outside the simulator. It answers only once the sim has bound it
 * to the page: until then `GetDataStorage()` throws (or is `null` before Coherent attaches), reads
 * return nothing and writes are dropped. The sim then fires `dataStorageReady` on the document.
 */
export function simStore(
  scope: object = globalThis,
  doc: ReadyEvents | null = typeof document === 'undefined' ? null : document,
): KeyValueStore | null {
  const get = pageFunction(scope, 'GetStoredData');
  const set = pageFunction(scope, 'SetStoredData');
  const remove = pageFunction(scope, 'DeleteStoredData');
  const storage = pageFunction(scope, 'GetDataStorage');
  if (!get || !set) return null;
  // Before the storage is bound, GetDataStorage() does not return null: it throws, because the
  // `datastorage` global it reads does not exist yet.
  const isReady = (): boolean => {
    if (!storage) return true;
    try {
      return Boolean(storage());
    } catch {
      return false;
    }
  };
  return {
    onReady: (callback) => {
      if (isReady()) return ready(callback);
      let done = false;
      const finish = (): void => {
        if (done || !isReady()) return;
        done = true;
        cancel();
        callback();
      };
      const timer = setInterval(finish, READY_POLL_MS);
      const cancel = (): void => {
        clearInterval(timer);
        doc?.removeEventListener('dataStorageReady', finish);
      };
      doc?.addEventListener('dataStorageReady', finish);
      return () => {
        done = true;
        cancel();
      };
    },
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
    onReady: ready,
  };
}
