import { createRun, type Take } from '@shot-director/take-format';
import type { Bridge } from './bridge.ts';
import type { Command, EndReason, Reply, Status } from './protocol.ts';

/**
 * A stand-in for the WASM module, for the browser preview (`pnpm --filter @shot-director/panel
 * dev`) and the tests. It plays takes against the clock and lets the preview switch the aircraft
 * between parked, taxiing and flying.
 */
export interface FakeBridge extends Bridge {
  setAircraft(aircraft: Status['aircraft']): void;
  setConnected(connected: boolean): void;
  /** As if the player picked another view in the simulator. */
  pickView(): void;
  readonly sent: readonly Command[];
  /** The work folder: `Exports/…` and `Inbox/…` file texts. */
  readonly files: Map<string, string>;
}

export const FAKE_AIRCRAFT = {
  parked: { title: 'FlyByWire A320neo', onGround: true, groundSpeedKt: 0, wingspanM: 35.8 },
  taxi: { title: 'FlyByWire A320neo', onGround: true, groundSpeedKt: 14, wingspanM: 35.8 },
  flying: { title: 'FlyByWire A320neo', onGround: false, groundSpeedKt: 260, wingspanM: 35.8 },
  cessna: {
    title: 'Cessna 172',
    onGround: true,
    groundSpeedKt: 0,
    wingspanM: 11,
    lengthM: 8.25,
    noseM: 2.37,
  },
} as const satisfies Record<string, NonNullable<Status['aircraft']>>;

export function createFakeBridge(now: () => number = () => Date.now()): FakeBridge {
  const listeners = new Set<(status: Status) => void>();
  const sent: Command[] = [];
  let status: Status = {
    v: 1,
    module: '0.0.0-preview',
    sim: { connected: true },
    aircraft: FAKE_AIRCRAFT.parked,
    playing: null,
    last: null,
  };
  let playing: { take: Take; startedAt: number; durationSec: number; scale: number } | null = null;
  let id = 0;
  let seq = 0;
  const files = new Map<string, string>();

  const publish = (): void => {
    if (playing) {
      const elapsedSec = (now() - playing.startedAt) / 1000;
      if (elapsedSec >= playing.durationSec) {
        end('finished');
        return;
      }
      status = {
        ...status,
        playing: {
          takeId: playing.take.id,
          title: playing.take.title,
          elapsedSec,
          durationSec: playing.durationSec,
          scale: playing.scale,
        },
      };
    }
    for (const listener of listeners) listener(status);
  };

  const end = (reason: EndReason): void => {
    if (!playing) return;
    seq += 1;
    status = { ...status, playing: null, last: { seq, takeId: playing.take.id, reason } };
    playing = null;
    publish();
  };

  const timer = setInterval(publish, 250);

  const reply = (ok: boolean, error?: string): Reply => ({
    id: ++id,
    ok,
    ...(error ? { error } : {}),
  });

  return {
    sent,
    files,
    send(command) {
      sent.push(command);
      switch (command.op) {
        case 'status':
          publish();
          return Promise.resolve(reply(true));
        case 'play': {
          if (!status.sim.connected || !status.aircraft) {
            return Promise.resolve(reply(false, 'No aircraft.'));
          }
          if (playing) end('replaced');
          const run = createRun(command.take, {
            ...(command.holdSec === undefined ? {} : { holdSec: command.holdSec }),
            aircraft: {
              wingspanM: status.aircraft.wingspanM,
              ...(status.aircraft.lengthM ? { lengthM: status.aircraft.lengthM } : {}),
              ...(status.aircraft.noseM === undefined ? {} : { noseM: status.aircraft.noseM }),
            },
          });
          playing = {
            take: command.take,
            startedAt: now(),
            durationSec: run.durationSec,
            scale: run.scale,
          };
          publish();
          return Promise.resolve(reply(true));
        }
        case 'stop':
          if (!playing) return Promise.resolve(reply(false, 'Nothing is playing.'));
          end('stopped');
          return Promise.resolve(reply(true));
        case 'export': {
          const file = `Exports/${command.file}`;
          files.set(file, command.text);
          return Promise.resolve({ ...reply(true), file });
        }
        case 'folder': {
          const names = (dir: string) =>
            [...files.keys()]
              .filter((path) => new RegExp(`^${dir}/[^/]+\\.(sdtake|sdpack)$`, 'i').test(path))
              .map((path) => path.slice(dir.length + 1))
              .sort();
          return Promise.resolve({
            ...reply(true),
            inbox: names('Inbox'),
            exports: names('Exports'),
          });
        }
        case 'inbox': {
          const inbox = [...files.entries()]
            .filter(([path]) => /^Inbox\/[^/]+\.(sdtake|sdpack)$/i.test(path))
            .map(([path, text]) => ({ name: path.slice('Inbox/'.length), text }))
            .sort((a, b) => (a.name < b.name ? -1 : 1));
          return Promise.resolve({ ...reply(true), files: inbox, skipped: [] });
        }
      }
    },
    onStatus(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      clearInterval(timer);
      listeners.clear();
    },
    setAircraft(aircraft) {
      status = { ...status, aircraft };
      publish();
    },
    setConnected(connected) {
      status = { ...status, sim: { connected } };
      if (!connected) end('error');
      publish();
    },
    pickView() {
      end('viewPicked');
    },
  };
}
