import { decodeShareCode, encodeShareCode, viewsFile, type Take } from '@shot-director/take-format';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAKE_AIRCRAFT, createFakeBridge, type FakeBridge } from '../fake-bridge.ts';
import { savedLibrary } from '../model/saved.ts';
import { VIEW_MAPS_KEY, savedViewMaps } from '../model/views.ts';
import type { Command } from '../protocol.ts';
import { memoryStore, type KeyValueStore } from '../storage.ts';
import { App } from './App.tsx';
import { SCAN_SHOWN_MS, SCAN_WAIT_MS } from './ViewsView.tsx';

let clock = 0;
/** Long enough for the camera to hold a view. */
const HELD = SCAN_SHOWN_MS + 300;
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

/** Lets `ms` pass, rendering after each status (an act batches its renders). */
const tick = async (ms: number) => {
  for (let left = ms; left > 0; left -= 250) {
    const step = Math.min(250, left);
    await act(async () => {
      clock += step;
      await vi.advanceTimersByTimeAsync(step);
    });
  }
};
const click = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const lastPlayed = (): Take => {
  const play = bridge.sent.findLast((c): c is Extract<Command, { op: 'play' }> => c.op === 'play');
  if (!play) throw new Error('nothing played');
  return play.take;
};
const views = (take: Take) =>
  take.shots.map((s) => (s.kind === 'view' ? `${s.view.type} ${String(s.view.index)}` : s.kind));

/** The A310 loaded, with the app open on Views. */
const openViews = async () => {
  render(<App bridge={bridge} store={store} now={() => 1000} />);
  await act(() => {
    bridge.setAircraft(FAKE_AIRCRAFT.a310);
  });
  await tick(300);
  click('Settings');
  click('Name this aircraft’s views');
};

describe('Views', () => {
  it('starts from the built-in map of the aircraft', async () => {
    await openViews();
    expect(screen.getByRole('region', { name: 'The A310' })).toBeTruthy();
    expect(screen.getByText('17 views · built in')).toBeTruthy();
    expect(screen.getByText('Right window · Fixed camera 11')).toBeTruthy();
    click('Show Porthole 01');
    await tick(300);
    expect(views(lastPlayed())).toEqual(['fixed 11']);
  });

  it('scans the views one by one, skipping those that are not there', async () => {
    await openViews();
    click('Scan the aircraft’s views one by one');
    await tick(HELD);
    // Seat 1 shows: named from the built-in map, ready to keep.
    expect(screen.getByLabelText<HTMLInputElement>('Seat 1 · 1 of 19').value).toBe('Pilot');
    click('Keep');
    await tick(HELD);
    fireEvent.input(screen.getByLabelText('Seat 2 · 2 of 19'), { target: { value: 'Close' } });
    click('Keep');
    await tick(HELD);
    click('Skip');
    await tick(HELD);
    click('Skip');
    // Seats 5 and 6 are counted but show the 4th. The simulator reports the seat asked for during
    // a frame: that is not showing it. Skipped after a wait.
    await tick(300);
    expect(screen.getByText('Looking for Seat 5…')).toBeTruthy();
    await tick(SCAN_WAIT_MS);
    expect(screen.getByText('Looking for Seat 6…')).toBeTruthy();
    // Fixed camera 0 shows: named once held.
    await tick(SCAN_WAIT_MS + HELD);
    const fixed0 = screen.getByLabelText<HTMLInputElement>('Fixed camera 0 · 7 of 19');
    expect(fixed0.value).toBe('Tail');
    click('Stop scan');
    await tick(300);
    expect(bridge.sent.at(-1)).toEqual({ op: 'stop' });
    // Keeping a view copies the built-in map: the player's now, with the new name.
    expect(screen.getByText('17 views · yours')).toBeTruthy();
    expect(screen.getByText('Close')).toBeTruthy();
    const kept = savedViewMaps(store).load();
    expect(kept).toHaveLength(1);
    expect(kept[0]?.model).toBe('A310');
    expect(kept[0]?.views.find((v) => v.type === 'pilot' && v.index === 2)?.name).toBe('Close');
  });

  it('names the view on screen and what it shows', async () => {
    await openViews();
    click('Show Light');
    await tick(300);
    click('Name the view on screen');
    fireEvent.input(screen.getByLabelText('Fixed camera 8'), { target: { value: 'Nose light' } });
    click('Left engine');
    click('Keep');
    expect(screen.getByText('Left engine · Fixed camera 8')).toBeTruthy();
    // The A310's left engine now plays this view.
    click('Back');
    click('Back to takes');
    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    click('Play Exterior cams');
    await tick(300);
    expect(views(lastPlayed())).toEqual([
      'fixed 0',
      'fixed 1',
      'fixed 8',
      'fixed 3',
      'fixed 9',
      'fixed 2',
    ]);
  });

  it('shares the map as a code, and forgets the player’s names', async () => {
    await openViews();
    click('Show Light');
    await tick(300);
    click('Name the view on screen');
    click('Left engine');
    click('Keep');
    click('Share');
    const code = screen.getByLabelText<HTMLInputElement>('Share code for “A310 views”');
    const decoded = decodeShareCode(code.value);
    expect(decoded.ok && decoded.value.kind).toBe('views');
    click('Forget your names for the A310');
    expect(screen.getByText('17 views · built in')).toBeTruthy();
    expect(store.get(VIEW_MAPS_KEY)).toBe(JSON.stringify({ v: 1, maps: [] }));
  });
});

describe('Roles', () => {
  it('play the flown aircraft’s own views, or stand-ins', async () => {
    render(<App bridge={bridge} store={store} />);
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.a310);
    });
    await tick(300);
    click('Play Seats & windows');
    await tick(300);
    expect(views(lastPlayed())).toEqual(['pilot 1', 'pilot 4', 'fixed 11', 'fixed 12', 'pilot 1']);
    // A Cessna 172 has no window views: still cameras stand in.
    await act(() => {
      bridge.setAircraft({ ...FAKE_AIRCRAFT.cessna, model: 'ZZZZ' });
    });
    await tick(300);
    click('Play Seats & windows');
    await tick(300);
    expect(views(lastPlayed())).toEqual(['pilot 1', 'pilot 1', 'path', 'path', 'pilot 1']);
  });

  it('come in shared codes', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    click('Import and share');
    const map = { model: 'ZZZZ', views: [{ name: 'Cabin', type: 'fixed' as const, index: 3 }] };
    const field = screen.getByLabelText('Share code');
    fireEvent.input(field, { target: { value: encodeShareCode(viewsFile([map])) } });
    fireEvent.submit(field.closest('form')!);
    expect(screen.getByRole('status').textContent).toBe('Added the views of the ZZZZ.');
    await tick(0);
    expect(savedViewMaps(store).load()).toEqual([map]);
  });
});

describe('Sequence', () => {
  it('makes one take of views and takes, plays it and saves it', async () => {
    render(<App bridge={bridge} store={store} now={() => 1000} />);
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.a310);
    });
    await tick(300);
    click('Shape a take');
    click('Make a sequence of views and takes');
    click('Add the Captain view (Pilot)');
    click('Add the Right window view (Porthole 01)');
    click('Add a take');
    click('Add Gate orbit');
    click('Move Gate orbit up');
    expect(screen.getByText('2. Gate orbit')).toBeTruthy();
    click('Preview');
    await tick(300);
    // The built-in orbit is built for the A310 flown: it stays an orbit.
    expect(views(lastPlayed())).toEqual(['pilot 1', 'orbit', 'fixed 11']);
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Boarding' } });
    click('Save to my takes');
    await tick(300);
    expect(screen.getByText('Saved “Boarding”.')).toBeTruthy();
    const saved = savedLibrary(store).load();
    expect(saved.map((e) => e.take.title)).toEqual(['Boarding']);
    expect(saved[0]?.take.when).toEqual({ onGround: true, maxGroundSpeedKt: 2 });
  });

  it('opens a saved sequence again, step by step, and saves it in its place', async () => {
    render(<App bridge={bridge} store={store} now={() => 1000} />);
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.a310);
    });
    await tick(300);
    click('Shape a take');
    click('Make a sequence of views and takes');
    click('Add the Captain view (Pilot)');
    click('Add a take');
    click('Add Gate orbit');
    click('Glide 2 s');
    fireEvent.input(screen.getByLabelText('Title'), { target: { value: 'Boarding' } });
    click('Save to my takes');
    await tick(300);
    const before = savedLibrary(store).load()[0];

    click('Edit Boarding');
    expect(screen.getByRole('region', { name: 'Edit Boarding' })).toBeTruthy();
    expect(screen.getByText('1. Captain')).toBeTruthy();
    expect(screen.getByText('2. Gate orbit')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Glide 2 s' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    click('Move Gate orbit up');
    click('Add the Right window view (Porthole 01)');
    click('Save changes');
    await tick(300);

    const saved = savedLibrary(store).load();
    expect(saved.map((e) => e.take.title)).toEqual(['Boarding']);
    expect(saved[0]?.take.id).toBe(before?.take.id);
    expect(saved[0]?.sequence?.steps.map((s) => s.label)).toEqual([
      'Gate orbit',
      'Captain',
      'Right window',
    ]);
    expect(saved[0]?.sequence?.blendSec).toBe(2);
  });

  it('removes steps, and needs one to play or save', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    click('Shape a take');
    click('Make a sequence of views and takes');
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Save to my takes' });
    expect(save.disabled).toBe(true);
    click('Add a take');
    click('Add Gate orbit');
    expect(screen.getByText('1. Gate orbit')).toBeTruthy();
    expect(save.disabled).toBe(false);
    click('Remove Gate orbit');
    expect(screen.getByText('Add the aircraft’s views and takes below, in order.')).toBeTruthy();
    expect(save.disabled).toBe(true);
  });
});
