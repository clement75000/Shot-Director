import type { Take } from '@shot-director/take-format';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bridge } from '../bridge.ts';
import { FAKE_AIRCRAFT, FAKE_AIRPORT, createFakeBridge, type FakeBridge } from '../fake-bridge.ts';
import { AIRPORT_REFRESH_MS } from '../hooks/use-airport.ts';
import type { Command, Reply } from '../protocol.ts';
import { memoryStore } from '../storage.ts';
import { App } from './App.tsx';

let clock = 0;
let bridge: FakeBridge;

beforeEach(() => {
  vi.useFakeTimers();
  clock = 0;
  bridge = createFakeBridge(() => clock);
});
afterEach(() => {
  cleanup();
  bridge.dispose();
  vi.useRealTimers();
});

const tick = async (ms: number) => {
  for (let left = ms; left > 0; left -= 250) {
    const step = Math.min(250, left);
    await act(async () => {
      clock += step;
      await vi.advanceTimersByTimeAsync(step);
    });
  }
};
const click = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const fly = (aircraft: Parameters<FakeBridge['setAircraft']>[0]) =>
  act(() => {
    bridge.setAircraft(aircraft);
  });
const open = async (over: Partial<Bridge> = {}) => {
  render(<App bridge={{ ...bridge, ...over }} store={memoryStore()} now={() => 1000} />);
  await tick(300);
  click('Airport spots');
};
const sent = (op: Command['op']) => bridge.sent.filter((c) => c.op === op).length;
const lastPlayed = (): Take | undefined =>
  bridge.sent.findLast((c): c is Extract<Command, { op: 'play' }> => c.op === 'play')?.take;
const runways = () =>
  screen.getAllByRole('region', { name: /^Runway/ }).map((r) => r.getAttribute('aria-label'));

describe('Airport spots', () => {
  it('lists the runways around, the nearest first and open', async () => {
    await fly(FAKE_AIRCRAFT.flying);
    await open();
    expect(screen.getByText('Looking for the airport…')).toBeTruthy();
    await tick(1000);
    expect(screen.getByText('Schiphol')).toBeTruthy();
    expect(screen.getByText('EHAM')).toBeTruthy();
    // On final for 18C: that runway first, whatever order the simulator gave them in.
    expect(runways()).toEqual(['Runway 18C / 36C', 'Runway 09 / 27']);
    const nearest = screen.getByRole('region', { name: 'Runway 18C / 36C' });
    expect(within(nearest).getAllByRole('listitem')).toHaveLength(6);
    expect(within(nearest).getAllByText(/^Too far: \d+\.\d km from the camera\.$/)).toHaveLength(6);
    expect(within(nearest).queryByText('27 threshold')).toBeNull();
  });

  it('plays a spot near the aircraft, from 3 m above the ground measured there', async () => {
    await fly(FAKE_AIRCRAFT.taxi);
    await open();
    await tick(1000);
    click('Play 27 threshold');
    await tick(250);
    const [shot] = lastPlayed()?.shots ?? [];
    expect(shot?.kind === 'world' && shot.at.altitude).toBeCloseTo(-0.71);
    expect(screen.getByText('Playing', { selector: '.sd-chip' })).toBeTruthy();
  });

  it('keeps the list as it is while the aircraft moves, and follows it to another airport', async () => {
    await fly(FAKE_AIRCRAFT.taxi);
    await open();
    await tick(1000);
    expect(runways()[0]).toBe('Runway 09 / 27');
    await fly(FAKE_AIRCRAFT.flying);
    await tick(AIRPORT_REFRESH_MS);
    expect(runways()[0]).toBe('Runway 09 / 27');
    // Its ground is known: measured once.
    const measured = sent('ground');
    await tick(AIRPORT_REFRESH_MS);
    expect(sent('ground')).toBe(measured);
    bridge.setAirport({ ...FAKE_AIRPORT, icao: 'EHLE', name: 'Lelystad' });
    await tick(AIRPORT_REFRESH_MS + 1000);
    expect(screen.getByText('Lelystad')).toBeTruthy();
    expect(runways()[0]).toBe('Runway 18C / 36C');
  });

  it('says when there is no airport, no flight and no simulator', async () => {
    bridge.setAirport(null);
    await open();
    await tick(1000);
    expect(screen.getByText(/^No airport within 10 km\./)).toBeTruthy();
    await fly(null);
    expect(screen.getByText(/^Load a flight:/)).toBeTruthy();
    await act(() => {
      bridge.setConnected(false);
    });
    expect(screen.getByText('Waiting for the simulator.', { selector: 'p' })).toBeTruthy();
  });

  it('stops asking once it is closed', async () => {
    await open();
    await tick(1000);
    click('Back to takes');
    const asked = sent('airport');
    await tick(3 * AIRPORT_REFRESH_MS);
    expect(sent('airport')).toBe(asked);
  });

  it('keeps a spot off when its ground can’t be measured, and tries again', async () => {
    let fails = true;
    const send = async (command: Command): Promise<Reply> => {
      const reply = await bridge.send(command);
      return fails && reply.ground ? { ...reply, ground: reply.ground.map(() => null) } : reply;
    };
    await fly(FAKE_AIRCRAFT.taxi);
    await open({ send });
    await tick(1000);
    expect(screen.getAllByText('The simulator gave no ground height here.')).toHaveLength(6);
    fails = false;
    await tick(AIRPORT_REFRESH_MS + 1000);
    expect(screen.queryByText('The simulator gave no ground height here.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Play 27 threshold' })).toHaveProperty(
      'disabled',
      false,
    );
  });

  it('says why when the module gives no airport', async () => {
    const send = async (command: Command): Promise<Reply> =>
      command.op === 'airport'
        ? { id: 0, ok: false, error: 'Unknown command: airport' }
        : bridge.send(command);
    await open({ send });
    await tick(500);
    expect(screen.getByText('Unknown command: airport')).toBeTruthy();
  });
});
