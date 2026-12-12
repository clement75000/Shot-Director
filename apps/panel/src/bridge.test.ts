import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCommBusBridge, type CommBusListener } from './bridge.ts';
import { EVENTS, type Status } from './protocol.ts';

/** A CommBus like the sim's: handlers by event name, and what the panel sent to the module. */
function fakeCommBus() {
  const handlers = new Map<string, (payload: string) => void>();
  const calls: { name: string; json: string }[] = [];
  let ready: (() => void) | undefined;
  const listener: CommBusListener = {
    on: (name, cb) => handlers.set(name, cb),
    off: (name) => handlers.delete(name),
    callWasm: (name, json) => calls.push({ name, json }),
  };
  return {
    register: (onReady?: () => void) => {
      ready = onReady;
      return listener;
    },
    ready: () => ready?.(),
    emit: (name: string, payload: unknown) => handlers.get(name)?.(`${JSON.stringify(payload)}\0`),
    handlers,
    calls,
  };
}

const status: Status = {
  v: 1,
  module: '0.1.0',
  sim: { connected: true },
  aircraft: null,
  playing: null,
  last: null,
};

describe('createCommBusBridge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('queues commands until the CommBus is ready, then sends them with an id and version', () => {
    const bus = fakeCommBus();
    const bridge = createCommBusBridge(bus.register);
    void bridge.send({ op: 'status' });
    expect(bus.calls).toEqual([]);
    bus.ready();
    expect(bus.calls).toEqual([{ name: EVENTS.command, json: '{"op":"status","v":1,"id":1}' }]);
    void bridge.send({ op: 'stop' });
    expect(bus.calls[1]?.json).toBe('{"op":"stop","v":1,"id":2}');
  });

  it('resolves a command with its reply', async () => {
    const bus = fakeCommBus();
    const bridge = createCommBusBridge(bus.register);
    bus.ready();
    const reply = bridge.send({ op: 'stop' });
    bus.emit(EVENTS.reply, { id: 99, ok: true });
    bus.emit(EVENTS.reply, { id: 1, ok: false, error: 'Nothing is playing.' });
    await expect(reply).resolves.toEqual({ id: 1, ok: false, error: 'Nothing is playing.' });
  });

  it('gives up on a command the module never answers', async () => {
    const bus = fakeCommBus();
    const bridge = createCommBusBridge(bus.register);
    const reply = bridge.send({ op: 'status' });
    vi.advanceTimersByTime(3000);
    await expect(reply).resolves.toEqual({
      id: 1,
      ok: false,
      error: 'The Shot Director module did not answer.',
    });
  });

  it('passes valid statuses to listeners and ignores garbage', () => {
    const bus = fakeCommBus();
    const bridge = createCommBusBridge(bus.register);
    const seen: Status[] = [];
    const off = bridge.onStatus((s) => seen.push(s));
    bus.emit(EVENTS.status, status);
    bus.emit(EVENTS.status, { nope: true });
    bus.handlers.get(EVENTS.status)?.('{not json');
    bus.handlers.get(EVENTS.reply)?.('{not json');
    expect(seen).toEqual([status]);
    off();
    bus.emit(EVENTS.status, status);
    expect(seen).toHaveLength(1);
  });

  it('lets go of the CommBus when disposed', () => {
    const bus = fakeCommBus();
    const bridge = createCommBusBridge(bus.register);
    void bridge.send({ op: 'status' });
    bridge.dispose();
    expect(bus.handlers.size).toBe(0);
  });
});
