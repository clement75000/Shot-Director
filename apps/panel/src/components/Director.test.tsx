import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAKE_AIRCRAFT, createFakeBridge, type FakeBridge } from '../fake-bridge.ts';
import { CUES_KEY } from '../model/cues.ts';
import { memoryStore, type KeyValueStore } from '../storage.ts';
import { App } from './App.tsx';

let clock = 0;
let bridge: FakeBridge;
let store: KeyValueStore;

beforeEach(() => {
  vi.useFakeTimers();
  clock = 0;
  bridge = createFakeBridge(() => clock);
  store = memoryStore();
});
afterEach(() => {
  cleanup();
  bridge.dispose();
  vi.useRealTimers();
});

const tick = async (ms: number) => {
  await act(async () => {
    clock += ms;
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const openDirector = async () => {
  render(<App bridge={bridge} store={store} />);
  await tick(300);
  press('Director');
};
const armDeparture = async () => {
  await openDirector();
  press('Start from Departure');
  press('Arm');
  await tick(300);
};
const list = () =>
  within(screen.getByRole('list', { name: 'Cues of the list' }))
    .getAllByRole('listitem')
    .map((li) => li.querySelector('.sd-row-label')?.textContent);

describe('Director', () => {
  it('makes a list of cues from the takes that can play then, and keeps it', async () => {
    await openDirector();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Arm' }).disabled).toBe(true);
    expect(screen.getByText('Add a cue first.')).toBeTruthy();
    press('Gear up');
    expect(screen.queryByRole('button', { name: 'Cue Gate orbit' })).toBeNull();
    press('Cue Gear and belly');
    press('Climbing through');
    press('500 ft');
    press('Cue High orbit');
    expect(list()).toEqual(['Gear up', 'Climbing through 500 ft']);
    press('Move Climbing through 500 ft, High orbit up');
    expect(list()).toEqual(['Climbing through 500 ft', 'Gear up']);
    press('Remove Gear up, Gear and belly');
    expect(list()).toEqual(['Climbing through 500 ft']);
    await tick(300);
    cleanup();
    await openDirector();
    expect(list()).toEqual(['Climbing through 500 ft']);
    // The list is kept; being armed never is.
    expect(screen.queryByText(/^Armed/)).toBeNull();
  });

  it('arms the list, says which cue plays, and disarms from any page', async () => {
    await armDeparture();
    const sent = bridge.sent.at(-1);
    expect(sent).toMatchObject({ op: 'arm', holdSec: 6 });
    expect(sent?.op === 'arm' && sent.cues.map((c) => [c.on, c.heightFt, c.take.id])).toEqual([
      ['takeoffRoll', undefined, 'takeoff-chase'],
      ['rotation', undefined, 'departure-wheels-up'],
      ['gearUp', undefined, 'gear-belly'],
      ['climb', 1000, 'air-full-circle'],
    ]);
    expect(screen.getByText('Armed · 4 left')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start from Departure' })).toBeNull();
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.flying);
      bridge.trigger('gearUp');
    });
    expect(screen.getByText('Gear up: playing “Gear and belly”.')).toBeTruthy();
    expect(screen.getByText('Played')).toBeTruthy();
    expect(screen.getByText('Armed · 3 left')).toBeTruthy();
    press('Back to takes');
    press('Disarm');
    await tick(300);
    expect(bridge.sent.at(-1)).toEqual({ op: 'disarm' });
    expect(screen.queryByText(/^Armed/)).toBeNull();
  });

  it('says why a cue was skipped', async () => {
    await armDeparture();
    await act(() => {
      bridge.trigger('climb');
    });
    expect(screen.getByRole('alert').textContent).toContain(
      'Climbing through 1,000 ft: “Full circle” was skipped. Only in flight.',
    );
  });

  it('disarms when a cue’s take is stopped, and when the flight ends', async () => {
    await armDeparture();
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.flying);
      bridge.trigger('gearUp');
    });
    press('Stop Gear and belly');
    await tick(300);
    expect(screen.queryByText(/^Armed/)).toBeNull();
    press('Arm');
    await tick(300);
    expect(screen.getByText('Armed · 4 left')).toBeTruthy();
    await act(() => {
      bridge.setAircraft(null);
    });
    expect(screen.getByText('Disarmed: the flight ended.')).toBeTruthy();
  });

  it('leaves out a cue whose take is gone', async () => {
    store.set(
      CUES_KEY,
      JSON.stringify({
        v: 1,
        cues: [
          { on: 'gearUp', takeKey: 'mine:gone', title: 'My old take' },
          { on: 'gearDown', takeKey: 'preset:main-gear', title: 'Main gear' },
        ],
      }),
    );
    await openDirector();
    expect(screen.getByText('My old take: not in your takes, left out.')).toBeTruthy();
    press('Arm');
    await tick(300);
    const sent = bridge.sent.at(-1);
    expect(sent?.op === 'arm' && sent.cues.map((c) => c.take.id)).toEqual(['main-gear']);
  });
});
