import {
  airportSpots,
  byLikelyRunway,
  spotGround,
  type Airport,
  type RunwaySpots,
  type WorldPoint,
} from '@shot-director/take-format';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Bridge } from '../bridge.ts';
import type { Command, Reply } from '../protocol.ts';

/** The aircraft moves on: which airport is around is asked again this often. */
export const AIRPORT_REFRESH_MS = 10_000;
/** The simulator answers the module later: the same question is put again after this. */
export const ASK_AGAIN_MS = 200;
const GIVE_UP_MS = 12_000;

export type AirportState =
  | { readonly kind: 'looking' }
  | { readonly kind: 'none' }
  | { readonly kind: 'failed'; readonly text: string }
  | {
      readonly kind: 'found';
      readonly airport: Airport;
      /** The likeliest first, as it was when the airport was found: the list doesn't move under the hand. */
      readonly runways: readonly RunwaySpots[];
      /** The ground's height at each spot, by its id; `null` while it is being measured. */
      readonly ground: ReadonlyMap<string, number> | null;
    };

const wait = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

/** Sends a command until its answer is no longer pending. */
async function ask(bridge: Bridge, command: Command, gone: () => boolean): Promise<Reply> {
  const end = Date.now() + GIVE_UP_MS;
  for (;;) {
    const reply = await bridge.send(command);
    if (reply.pending !== true || gone()) return reply;
    if (Date.now() > end)
      return { id: reply.id, ok: false, error: 'The simulator did not answer.' };
    await wait(ASK_AGAIN_MS);
  }
}

async function measureSpots(
  bridge: Bridge,
  airport: Airport,
  runways: readonly RunwaySpots[],
  gone: () => boolean,
): Promise<ReadonlyMap<string, number>> {
  const spots = runways.flatMap((r) => r.spots);
  const points = spots.map((s) => [s.latitude, s.longitude] as const);
  const reply = await ask(bridge, { op: 'ground', points }, gone);
  const heights = new Map<string, number>();
  spots.forEach((spot, i) => {
    const metres = spotGround(airport, reply.ground?.[i]);
    if (metres !== null) heights.set(spot.id, metres);
  });
  return heights;
}

/**
 * The airport around the aircraft and its spots, kept up to date while the page is open. `loaded` is
 * whether there is an aircraft at all, `position` where it is.
 */
export function useAirport(
  bridge: Bridge,
  loaded: boolean,
  position: WorldPoint | undefined,
  /** Its true heading while it is in the air. */
  flyingDeg: number | undefined,
): AirportState {
  const [state, setState] = useState<AirportState>({ kind: 'looking' });
  const now = useRef({ position, flyingDeg });
  now.current = { position, flyingDeg };

  useEffect(() => {
    setState({ kind: 'looking' });
    if (!loaded) return;
    let left = false;
    const gone = (): boolean => left;
    let shown: Extract<AirportState, { kind: 'found' }> | null = null;

    const refresh = async (): Promise<void> => {
      const reply = await ask(bridge, { op: 'airport' }, gone);
      if (gone()) return;
      if (!reply.ok) {
        // One missed answer doesn't take away the airport shown.
        if (!shown) setState({ kind: 'failed', text: reply.error ?? 'No answer.' });
        return;
      }
      const airport = reply.airport ?? null;
      if (!airport) {
        shown = null;
        setState({ kind: 'none' });
        return;
      }
      if (shown?.airport.icao !== airport.icao) {
        const { position: from, flyingDeg: heading } = now.current;
        const spots = airportSpots(airport);
        const runways = from ? byLikelyRunway(from, spots, heading) : spots;
        shown = { kind: 'found', airport, runways, ground: null };
        setState(shown);
      }
      const spots = shown.runways.reduce((n, r) => n + r.spots.length, 0);
      if (shown.ground?.size === spots) return;
      const ground = await measureSpots(bridge, shown.airport, shown.runways, gone);
      if (gone()) return;
      shown = { ...shown, ground };
      setState(shown);
    };
    const keepUp = async (): Promise<void> => {
      while (!gone()) {
        await refresh();
        await wait(AIRPORT_REFRESH_MS);
      }
    };
    void keepUp();
    return () => {
      left = true;
    };
  }, [bridge, loaded]);

  return state;
}
