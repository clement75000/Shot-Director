import { encodeShareCode, PRESET_BY_ID, type Take } from '@shot-director/take-format';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAKE_AIRCRAFT, createFakeBridge, type FakeBridge } from '../fake-bridge.ts';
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
  await act(async () => {
    clock += ms;
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe('App', () => {
  it('shows the aircraft and only the takes that fit now', async () => {
    render(<App bridge={bridge} />);
    await tick(300);
    expect(screen.getByText(/FlyByWire A320neo · On the ground · 0 kt/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play Gate orbit' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Play High orbit' })).toBeNull();
  });

  it('shows every take with the reason it cannot play', async () => {
    render(<App bridge={bridge} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    const play = screen.getByRole<HTMLButtonElement>('button', { name: 'Play High orbit' });
    expect(play.disabled).toBe(true);
    expect(screen.getAllByText('Only in flight.').length).toBeGreaterThan(0);
  });

  it('plays a take, shows its progress, and stops it', async () => {
    render(<App bridge={bridge} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Play Gate orbit' }));
    await tick(5000);
    expect(bridge.sent.at(-1)).toMatchObject({ op: 'play', holdSec: 6 });
    expect(screen.getByRole('progressbar', { name: /Gate orbit: 0:19 left/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stop Gate orbit' }));
    await tick(300);
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says so when the player takes the camera back', async () => {
    render(<App bridge={bridge} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Play Gate orbit' }));
    await tick(1000);
    await act(() => {
      bridge.pickView();
    });
    expect(screen.getByRole('alert').textContent).toBe('Stopped: you picked another view.');
  });

  it('changes the hold time for cuts within its limits', async () => {
    render(<App bridge={bridge} />);
    await tick(300);
    const longer = screen.getByRole('button', { name: 'Longer cuts' });
    for (let i = 0; i < 40; i++) fireEvent.click(longer);
    expect(screen.getByText('30 s')).toBeTruthy();
    expect((longer as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Shorter cuts' }));
    expect(screen.getByText('29 s')).toBeTruthy();
  });

  it('imports a share code and lists the take', async () => {
    render(<App bridge={bridge} />);
    await tick(300);
    const mine: Take = {
      ...PRESET_BY_ID.get('high-orbit')!,
      id: 'my-orbit',
      title: 'My orbit',
    };
    const field = screen.getByLabelText('Share code');
    fireEvent.input(field, { target: { value: encodeShareCode(mine) } });
    fireEvent.submit(field.closest('form')!);
    expect(screen.getByRole('status').textContent).toBe('Added “My orbit”.');
    expect(screen.getByText('My orbit')).toBeTruthy();
    fireEvent.input(field, { target: { value: 'garbage' } });
    fireEvent.submit(field.closest('form')!);
    expect(screen.getByRole('status').textContent).toBe('A share code starts with SD1.');
  });

  it('follows the aircraft and the simulator', async () => {
    render(<App bridge={bridge} />);
    await tick(300);
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.flying);
    });
    expect(screen.getByRole('button', { name: 'Play High orbit' })).toBeTruthy();
    await act(() => {
      bridge.setConnected(false);
    });
    expect(screen.getByText('Waiting for the simulator…')).toBeTruthy();
    await act(() => {
      bridge.setConnected(true);
      bridge.setAircraft(null);
    });
    expect(screen.getByText('Load a flight to film it.')).toBeTruthy();
  });

  it('tells the player when the module never answers', async () => {
    const silent = { ...bridge, onStatus: () => () => undefined };
    render(<App bridge={silent} />);
    expect(screen.getByText('Connecting…')).toBeTruthy();
    await tick(4100);
    expect(screen.getByText(/not answering/)).toBeTruthy();
  });
});
