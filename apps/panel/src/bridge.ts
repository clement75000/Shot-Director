import {
  EVENTS,
  PROTOCOL_VERSION,
  parsePayload,
  replySchema,
  statusSchema,
  type Command,
  type Reply,
  type Status,
} from './protocol.ts';

/** The panel's only way to the module: commands out, status and replies in. */
export interface Bridge {
  send(command: Command): Promise<Reply>;
  onStatus(listener: (status: Status) => void): () => void;
  dispose(): void;
}

/** The sim's CommBus listener (/JS/Services/CommBus.js). */
export interface CommBusListener {
  on(name: string, callback: (payload: string) => void): void;
  off(name: string, callback: (payload: string) => void): void;
  callWasm(name: string, json: string): unknown;
}

export type RegisterCommBusListener = (onReady?: () => void) => CommBusListener;

/** A command the module did not answer in time. */
const REPLY_TIMEOUT_MS = 3000;

export function createCommBusBridge(register: RegisterCommBusListener): Bridge {
  const statusListeners = new Set<(status: Status) => void>();
  const pending = new Map<
    number,
    { resolve: (reply: Reply) => void; timer: ReturnType<typeof setTimeout> }
  >();
  let nextId = 1;
  let ready = false;
  const queue: string[] = [];

  const handleStatus = (payload: string): void => {
    const status = parsePayload(statusSchema, payload);
    if (status) for (const listener of statusListeners) listener(status);
  };
  const handleReply = (payload: string): void => {
    const reply = parsePayload(replySchema, payload);
    if (!reply) return;
    const entry = pending.get(reply.id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(reply.id);
    entry.resolve(reply);
  };

  const listener = register(() => {
    ready = true;
    for (const json of queue.splice(0)) listener.callWasm(EVENTS.command, json);
  });
  listener.on(EVENTS.status, handleStatus);
  listener.on(EVENTS.reply, handleReply);

  return {
    send(command) {
      const id = nextId++;
      const json = JSON.stringify({ ...command, v: PROTOCOL_VERSION, id });
      return new Promise<Reply>((resolve) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          resolve({ id, ok: false, error: 'The Shot Director module did not answer.' });
        }, REPLY_TIMEOUT_MS);
        pending.set(id, { resolve, timer });
        if (ready) listener.callWasm(EVENTS.command, json);
        else queue.push(json);
      });
    },
    onStatus(callback) {
      statusListeners.add(callback);
      return () => statusListeners.delete(callback);
    },
    dispose() {
      listener.off(EVENTS.status, handleStatus);
      listener.off(EVENTS.reply, handleReply);
      for (const entry of pending.values()) clearTimeout(entry.timer);
      pending.clear();
      statusListeners.clear();
    },
  };
}
