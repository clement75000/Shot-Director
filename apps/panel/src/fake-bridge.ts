import { createRun, fitProfileKey, type Airport, type Take } from '@shot-director/take-format';
import type { Bridge } from './bridge.ts';
import { aircraftPoints } from './model/shape.ts';
import type { Command, EndReason, KeptProfile, Reply, Status } from './protocol.ts';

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
  /** The measurements kept (fit profiles), oldest first. */
  readonly profiles: KeptProfile[];
  /** The airport around: none when `null`. */
  setAirport(airport: Airport | null): void;
}

/** The eyepoint every fake aircraft has, so a shared measurement fits it when its type matches. */
export const FAKE_EYEPOINT: readonly [number, number, number] = [0, 1.33, 15.83];

/** Two of Schiphol's runways, as the module reads them (2026-12-24). */
export const FAKE_AIRPORT: Airport = {
  icao: 'EHAM',
  name: 'Schiphol',
  altitude: -3.708,
  runways: [
    {
      latitude: 52.317521,
      longitude: 4.771579,
      heading: 86.797,
      lengthM: 3460.11,
      widthM: 45,
      primary: { name: '09', thresholdM: 98.07 },
      secondary: { name: '27', thresholdM: 0 },
    },
    {
      latitude: 52.316596,
      longitude: 4.738684,
      heading: 183.217,
      lengthM: 3297.79,
      widthM: 46.96,
      primary: { name: '18C', thresholdM: 0 },
      secondary: { name: '36C', thresholdM: 449.29 },
    },
  ],
};

export const FAKE_AIRCRAFT = {
  parked: { title: 'FlyByWire A320neo', onGround: true, groundSpeedKt: 0, wingspanM: 35.8 },
  /** Lining up on runway 27. */
  taxi: {
    title: 'FlyByWire A320neo',
    onGround: true,
    groundSpeedKt: 14,
    wingspanM: 35.8,
    position: { latitude: 52.3184, longitude: 4.796, altitude: -0.6 },
  },
  /** On final for runway 18C, 2 km out. */
  flying: {
    title: 'FlyByWire A320neo',
    onGround: false,
    groundSpeedKt: 260,
    wingspanM: 35.8,
    position: { latitude: 52.3494, longitude: 4.7417, altitude: 105 },
    headingDeg: 183,
  },
  /** As the module reads the FlyByWire A32NX parked (2026-12-13), before it is measured. */
  a32nx: {
    title: 'FlyByWire A320neo',
    onGround: true,
    groundSpeedKt: 0,
    wingspanM: 35.8,
    lengthM: 37.59,
    noseM: 15.83,
    fit: 'estimated',
    eyeHeightM: 1.33,
    engines: [
      [-5.75, -1.5, 3],
      [5.75, -1.5, 3],
    ],
    gear: { nose: [0, -2.83, 8.26], left: [-4.27, -2.92, -3.96], right: [4.27, -2.92, -3.96] },
    views: { pilot: 5, instrument: 40, quickview: 8, externalQuickview: 8, fixed: 19 },
  },
  /** As the module reads the A310 (2026-12-15): its views are mapped in the built-in maps. */
  a310: {
    title: 'A310-300 White Livery',
    model: 'A310',
    onGround: true,
    groundSpeedKt: 0,
    wingspanM: 43.9,
    lengthM: 46.1,
    noseM: 19.36,
    fit: 'estimated',
    views: { pilot: 6, instrument: 42, quickview: 8, externalQuickview: 8, fixed: 13 },
  },
  cessna: {
    title: 'Cessna 172',
    onGround: true,
    groundSpeedKt: 0,
    wingspanM: 11,
    lengthM: 8.25,
    noseM: 2.77,
    engines: [[0, 0.1, 2.07]],
  },
} as const satisfies Record<string, NonNullable<Status['aircraft']>>;

export function createFakeBridge(now: () => number = () => Date.now()): FakeBridge {
  const listeners = new Set<(status: Status) => void>();
  const sent: Command[] = [];
  const COCKPIT: NonNullable<Status['camera']> = { state: 2, view: 'pilot', index: 1 };
  let status: Status = {
    v: 1,
    module: '0.0.0-preview',
    sim: { connected: true },
    aircraft: FAKE_AIRCRAFT.parked,
    camera: COCKPIT,
    playing: null,
    last: null,
  };
  /**
   * The camera a take's first frame shows: an aircraft view (an index past the aircraft's last
   * shows its last, as in the simulator), or ours. `asked` is what the simulator reports for a
   * frame after the write: the view asked for, even one it does not have.
   */
  const cameraFor = (take: Take, asked = false): NonNullable<Status['camera']> => {
    const first = take.shots[0];
    if (first?.kind !== 'view') return { state: 7, view: null };
    const counts = status.aircraft?.views;
    const { type, index } = first.view;
    // The counts are an upper bound: seats past the 4th show the 4th (the A310 counts 6).
    const last = counts ? (type === 'pilot' ? Math.min(4, counts.pilot) : counts[type] - 1) : 99;
    const shown = Math.max(type === 'pilot' ? 1 : 0, Math.min(index, last));
    return {
      state: type === 'fixed' ? 5 : type === 'externalQuickview' ? 3 : 2,
      view: type,
      index: asked ? index : shown,
    };
  };
  /** The camera the next status shows, after the echo of a write. */
  let nextCamera: Status['camera'] | null = null;
  let playing: { take: Take; startedAt: number; durationSec: number; scale: number } | null = null;
  let id = 0;
  let seq = 0;
  let airport: Airport | null = FAKE_AIRPORT;
  /** Questions the simulator answers later: pending the first time, as with the real module. */
  const asked = new Set<string>();
  const pending = (question: string): boolean => {
    if (asked.has(question)) return false;
    asked.add(question);
    return true;
  };
  const files = new Map<string, string>();
  const profiles: KeptProfile[] = [];
  /** The aircraft as the module estimates it, before any measurement. */
  let estimated: Status['aircraft'] = status.aircraft;

  const sameAircraft = (p: KeptProfile, key: string, eyepoint: readonly number[]): boolean =>
    fitProfileKey(p) === key && p.eyepoint.every((c, i) => Math.abs(c - (eyepoint[i] ?? 0)) <= 0.1);
  const flownKey = (): string | null => {
    const a = status.aircraft;
    return a ? fitProfileKey({ model: a.model ?? '', title: a.title }) : null;
  };
  const keep = (p: KeptProfile): void => {
    const at = profiles.findIndex((q) => sameAircraft(q, fitProfileKey(p), p.eyepoint));
    if (at >= 0) profiles.splice(at, 1);
    profiles.push(p);
  };
  /** The status's fit, from the measurement of the aircraft flown now (or the estimate). */
  const refit = (): void => {
    const key = flownKey();
    const p = key === null ? undefined : profiles.find((q) => sameAircraft(q, key, FAKE_EYEPOINT));
    const base = estimated;
    if (!base) return;
    status = {
      ...status,
      aircraft: p ? { ...base, lengthM: p.lengthM, noseM: p.noseM, fit: 'measured' } : base,
    };
  };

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
    if (nextCamera) {
      status = { ...status, camera: nextCamera };
      nextCamera = null;
    }
  };

  const end = (reason: EndReason): void => {
    if (!playing) return;
    seq += 1;
    nextCamera = null;
    status = {
      ...status,
      camera: COCKPIT,
      playing: null,
      last: { seq, takeId: playing.take.id, reason },
    };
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
    profiles,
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
              points: aircraftPoints(status.aircraft),
            },
          });
          playing = {
            take: command.take,
            startedAt: now(),
            durationSec: run.durationSec,
            scale: run.scale,
          };
          status = { ...status, camera: cameraFor(command.take, true) };
          nextCamera = cameraFor(command.take);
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
              .filter((path) =>
                new RegExp(`^${dir}/[^/]+\\.(sdtake|sdpack|sdfit|sdviews)$`, 'i').test(path),
              )
              .map((path) => path.slice(dir.length + 1))
              .sort();
          return Promise.resolve({
            ...reply(true),
            inbox: names('Inbox'),
            exports: names('Exports'),
          });
        }
        case 'fit': {
          if ('profiles' in command) {
            for (const p of command.profiles) keep(p);
            const key = flownKey();
            refit();
            publish();
            const fitsNow =
              key !== null && command.profiles.some((p) => sameAircraft(p, key, FAKE_EYEPOINT));
            return Promise.resolve({ ...reply(true), fitsNow });
          }
          if ('eyepoint' in command) {
            const key = fitProfileKey(command);
            const at = profiles.findIndex((p) => sameAircraft(p, key, command.eyepoint));
            if (at < 0) return Promise.resolve(reply(false, 'No such measurement.'));
            profiles.splice(at, 1);
            refit();
            publish();
            return Promise.resolve(reply(true));
          }
          const aircraft = status.aircraft;
          const key = flownKey();
          if (!aircraft || key === null)
            return Promise.resolve(reply(false, 'Load a flight first.'));
          if ('forget' in command) {
            const at = profiles.findIndex((p) => sameAircraft(p, key, FAKE_EYEPOINT));
            if (at >= 0) profiles.splice(at, 1);
          } else {
            keep({
              ...(aircraft.model ? { model: aircraft.model } : {}),
              title: aircraft.title,
              eyepoint: [...FAKE_EYEPOINT],
              lengthM: command.lengthM,
              noseM: command.noseM,
            });
          }
          refit();
          publish();
          return Promise.resolve(reply(true));
        }
        case 'profiles':
          return Promise.resolve({ ...reply(true), profiles: [...profiles] });
        case 'airport':
          if (!status.aircraft) return Promise.resolve(reply(false, 'Load a flight first.'));
          return Promise.resolve(
            pending('airport') ? { ...reply(true), pending: true } : { ...reply(true), airport },
          );
        case 'ground':
          return Promise.resolve(
            pending(JSON.stringify(command.points))
              ? { ...reply(true), pending: true }
              : { ...reply(true), ground: command.points.map(() => -3.71) },
          );
        case 'inbox': {
          const inbox = [...files.entries()]
            .filter(([path]) => /^Inbox\/[^/]+\.(sdtake|sdpack|sdfit|sdviews)$/i.test(path))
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
      estimated = aircraft;
      status = { ...status, aircraft };
      refit();
      publish();
    },
    setConnected(connected) {
      status = { ...status, sim: { connected } };
      if (!connected) end('error');
      publish();
    },
    setAirport(next) {
      airport = next;
      asked.clear();
    },
    pickView() {
      end('viewPicked');
    },
  };
}
