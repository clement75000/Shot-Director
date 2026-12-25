import {
  decodeShareCode,
  encodeShareCode,
  fitFile,
  PRESET_BY_ID,
  serializeDocument,
  type Take,
} from '@shot-director/take-format';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAKE_AIRCRAFT, FAKE_EYEPOINT, createFakeBridge, type FakeBridge } from '../fake-bridge.ts';
import { entry } from '../model/library.ts';
import { savedRings } from '../model/rings.ts';
import { savedLibrary } from '../model/saved.ts';
import type { Status } from '../protocol.ts';
import { memoryStore, type KeyValueStore } from '../storage.ts';
import { App, NOTICE_OK_MS } from './App.tsx';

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

/** Import & share, from the library. */
const openImport = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Import and share' }));
};
/** Pastes a share code in Import & share and imports it. */
const importCode = (code: string) => {
  const field = screen.getByLabelText('Share code');
  fireEvent.input(field, { target: { value: code } });
  fireEvent.submit(field.closest('form')!);
};
const backToTakes = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Back to takes' }));
};
/** Opens a folded section of Settings. */
const unfold = (title: string) => {
  fireEvent.click(screen.getByRole('button', { name: title, expanded: false }));
};

describe('App', () => {
  it('shows the aircraft and only the takes that fit now', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    expect(screen.getByText(/FlyByWire A320neo · On the ground · 0 kt/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play Gate orbit' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Play High orbit' })).toBeNull();
  });

  it('shows every take with the reason it cannot play', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    const play = screen.getByRole<HTMLButtonElement>('button', { name: 'Play High orbit' });
    expect(play.disabled).toBe(true);
    expect(screen.getAllByText('Only in flight.').length).toBeGreaterThan(0);
  });

  it('lists the shaped presets like the others, with no chip', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    const row = screen.getByRole('button', { name: 'Play Gate quarter' }).closest('li')!;
    expect(row.querySelector('.sd-chip')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share Gate quarter' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove Gate quarter' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    expect(screen.getByRole('button', { name: 'Play Air showcase' })).toBeTruthy();
  });

  it('plays a take, shows its progress, and stops it', async () => {
    render(<App bridge={bridge} store={store} />);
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
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Play Gate orbit' }));
    await tick(1000);
    await act(() => {
      bridge.pickView();
    });
    expect(screen.getByRole('alert').textContent).toBe('Stopped: you picked another view.');
  });

  it('changes the hold time for cuts within its limits, when a take listed holds', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    // Parked, Seats & windows holds its shots: the hold time is shown.
    const longer = screen.getByRole('button', { name: 'Longer cuts' });
    for (let i = 0; i < 40; i++) fireEvent.click(longer);
    expect(screen.getByText('30 s')).toBeTruthy();
    expect((longer as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Shorter cuts' }));
    expect(screen.getByText('29 s')).toBeTruthy();
  });

  it('marks only the takes whose length the hold time sets', async () => {
    const { container } = render(<App bridge={bridge} store={store} />);
    await tick(300);
    const marked = [...container.querySelectorAll('.sd-take-cut')].map(
      (m) => m.closest('li')?.querySelector('.sd-take-title')?.textContent,
    );
    expect(marked).toContain('Seats & windows');
    expect(marked).not.toContain('Gate orbit');
  });

  it('imports a share code and lists the take', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    const mine: Take = {
      ...PRESET_BY_ID.get('high-orbit')!,
      id: 'my-orbit',
      title: 'My orbit',
    };
    openImport();
    importCode('');
    expect(screen.getByRole('status').textContent).toBe('Paste a code first: it starts with SD1.');
    importCode('garbage');
    expect(screen.getByRole('status').textContent).toBe('A share code starts with SD1.');
    importCode(encodeShareCode(mine));
    expect(screen.getByRole('status').textContent).toBe('Added “My orbit”.');
    backToTakes();
    expect(screen.getByText('My orbit')).toBeTruthy();
  });

  it('saves a take as a file in Exports', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    const mine: Take = { ...PRESET_BY_ID.get('high-orbit')!, id: 'my-orbit', title: 'My orbit' };
    openImport();
    importCode(encodeShareCode(mine));
    backToTakes();
    fireEvent.click(screen.getByRole('button', { name: 'Share My orbit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save “My orbit” as a file' }));
    await tick(0);
    expect(
      screen.getByText('Saved Exports/my-orbit.sdtake in Shot Director’s work folder.'),
    ).toBeTruthy();
    const saved = bridge.files.get('Exports/my-orbit.sdtake') ?? '';
    expect(saved.endsWith('}\n')).toBe(true);
    expect(JSON.parse(saved)).toEqual(mine);
  });

  it('imports the take files in the Inbox, and counts them', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    openImport();
    await tick(0);
    expect(screen.getByText('Inbox: empty')).toBeTruthy();
    const inbox = screen.getByRole('button', { name: 'Import the files in the Inbox folder' });
    fireEvent.click(inbox);
    await tick(0);
    expect(screen.getByText(/^The Inbox is empty\./)).toBeTruthy();

    const mine: Take = { ...PRESET_BY_ID.get('gate-orbit')!, id: 'from-file', title: 'From file' };
    bridge.files.set('Inbox/From-File.SDTAKE', serializeDocument(mine));
    bridge.files.set('Inbox/broken.sdtake', '{');
    fireEvent.click(inbox);
    expect(inbox.textContent).toBe('Importing…');
    await tick(0);
    expect(screen.getByText(/^Added “From file”\. Not imported: broken\.sdtake: /)).toBeTruthy();
    expect(screen.getByText('Inbox: 2 files')).toBeTruthy();
    backToTakes();
    expect(screen.getByRole('button', { name: 'Play From file' })).toBeTruthy();
  });

  it('shares an imported take as a code, and copies it', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    const mine: Take = { ...PRESET_BY_ID.get('high-orbit')!, id: 'my-orbit', title: 'My orbit' };
    openImport();
    importCode(encodeShareCode(mine));
    backToTakes();
    // Presets are in every library: only the player's and imported takes have Share.
    expect(screen.queryByRole('button', { name: 'Share High orbit' })).toBeNull();

    const share = screen.getByRole('button', { name: 'Share My orbit' });
    fireEvent.click(share);
    expect(share.getAttribute('aria-expanded')).toBe('true');
    const code = screen.getByLabelText<HTMLInputElement>('Share code for “My orbit”');
    const decoded = decodeShareCode(code.value);
    expect(decoded.ok && decoded.value).toEqual({ kind: 'take', take: mine });

    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(screen.getByText('Copied. Paste it in a chat or a comment.')).toBeTruthy();
    execCommand.mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(screen.getByText('Could not copy: the code is selected, press Ctrl+C.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByLabelText('Share code for “My orbit”')).toBeNull();
    fireEvent.click(share);
    fireEvent.click(share);
    expect(screen.queryByLabelText('Share code for “My orbit”')).toBeNull();
  });

  it('follows the aircraft and the simulator', async () => {
    render(<App bridge={bridge} store={store} />);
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
    render(<App bridge={silent} store={store} />);
    expect(screen.getByText('Connecting…')).toBeTruthy();
    await tick(4100);
    expect(screen.getByText(/not answering/)).toBeTruthy();
  });

  it('keeps imported takes for the next session', async () => {
    const first = render(<App bridge={bridge} store={store} />);
    await tick(300);
    openImport();
    importCode(encodeShareCode({ ...PRESET_BY_ID.get('gate-orbit')!, id: 'kept', title: 'Kept' }));
    first.unmount();
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    expect(screen.getByText('Kept')).toBeTruthy();
  });

  it('announces the connection, not every change of speed', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    const live = document.querySelector('.sd-header [aria-live]');
    expect(live?.textContent).toBe('Connected. FlyByWire A320neo, on the ground.');
    expect(document.querySelector('.sd-header')?.getAttribute('aria-live')).toBeNull();
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.flying);
    });
    expect(screen.getByText(/FlyByWire A320neo · In flight · 260 kt/)).toBeTruthy();
    expect(live?.textContent).toBe('Connected. FlyByWire A320neo, in flight.');
  });

  it('shows Play as starting until the module answers', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    const play = screen.getByRole<HTMLButtonElement>('button', { name: 'Play Gate orbit' });
    fireEvent.click(play);
    expect(play.getAttribute('aria-busy')).toBe('true');
    expect(play.disabled).toBe(true);
    await tick(300);
    expect(play.getAttribute('aria-busy')).toBe('false');
  });

  it('says when the status is lost while a take plays', async () => {
    let deliver: ((status: Status) => void) | null = null;
    const quiet = {
      ...bridge,
      onStatus: (listener: (status: Status) => void) => {
        deliver = listener;
        return () => undefined;
      },
    };
    render(<App bridge={quiet} store={store} />);
    const playing: Status = {
      v: 1,
      module: '0.0.0-test',
      sim: { connected: true },
      aircraft: FAKE_AIRCRAFT.parked,
      playing: {
        takeId: 'gate-orbit',
        title: 'Gate orbit',
        elapsedSec: 2,
        durationSec: 24,
        scale: 1,
      },
      last: null,
    };
    await act(() => {
      deliver?.(playing);
    });
    const now = screen.getByRole('region', { name: 'Now playing' });
    expect(now.querySelector('.sd-kicker')?.textContent).toBe('Playing');
    // The row playing says so in words, not only by its border.
    expect(document.querySelector('.sd-take--active .sd-chip--on')?.textContent).toBe('Playing');
    await tick(4100);
    expect(screen.getByText('Status lost')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      'No news from the simulator: Stop may not reach it.',
    );
    expect(screen.getByRole('button', { name: 'Stop Gate orbit' })).toBeTruthy();
  });

  it('offers all takes when none fits now', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    await act(() => {
      bridge.setAircraft(null);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show all takes' }));
    expect(screen.getByRole('button', { name: /^All/, pressed: true })).toBeTruthy();
    expect(screen.getAllByText('Load a flight first.').length).toBeGreaterThan(0);
  });

  it('lets a notice that went well go by itself, and keeps errors until dismissed', async () => {
    render(<App bridge={bridge} store={store} now={() => 36} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Shape a take' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save as take…' }));
    fireEvent.submit(screen.getByLabelText('Title').closest('form')!);
    expect(screen.getByRole('status').textContent).toBe('Saved “Orbit”.');
    await tick(NOTICE_OK_MS + 100);
    expect(screen.queryByText('Saved “Orbit”.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Play Gate orbit' }));
    await tick(1000);
    await act(() => {
      bridge.pickView();
    });
    await tick(NOTICE_OK_MS + 100);
    expect(screen.getByRole('alert').textContent).toBe('Stopped: you picked another view.');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads the saved takes only once the store is ready, and saves nothing before', async () => {
    const inner = memoryStore();
    savedLibrary(inner).save([
      entry('mine', { ...PRESET_BY_ID.get('gate-orbit')!, id: 'later', title: 'Later' }),
    ]);
    let becomeReady: (() => void) | null = null;
    const writes: string[] = [];
    const slow: KeyValueStore = {
      get: (k) => (becomeReady === null ? inner.get(k) : null),
      set: (k, v) => {
        writes.push(k);
        inner.set(k, v);
      },
      remove: (k) => {
        writes.push(k);
        inner.remove(k);
      },
      onReady: (callback) => {
        becomeReady = callback;
        return () => undefined;
      },
    };
    render(<App bridge={bridge} store={slow} />);
    await tick(300);
    expect(screen.queryByText('Later')).toBeNull();
    expect(writes).toEqual([]);
    const ready = becomeReady as (() => void) | null;
    becomeReady = null;
    await act(() => {
      ready?.();
    });
    expect(screen.getByText('Later')).toBeTruthy();
    expect(writes).toEqual([]);
  });
});

describe('Shape', () => {
  const openShape = async () => {
    render(<App bridge={bridge} store={store} now={() => 36} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Shape a take' }));
  };
  const slider = (name: string) => screen.getByRole('slider', { name });

  it('opens on an orbit sized to the aircraft', async () => {
    await openShape();
    expect(screen.getByRole('button', { name: 'Orbit', pressed: true })).toBeTruthy();
    // 1.1 × the aircraft's biggest dimension (the fake A320 says only its 35.8 m wingspan).
    expect(slider('Distance').getAttribute('aria-valuetext')).toBe('39 m');
    expect(screen.getByRole('img', { name: 'Seen from above, nose up' })).toBeTruthy();
  });

  it('moves a slider with its buttons and the keyboard, within its range', async () => {
    await openShape();
    fireEvent.click(screen.getByRole('button', { name: 'More distance' }));
    expect(slider('Distance').getAttribute('aria-valuenow')).toBe('40');
    fireEvent.keyDown(slider('Distance'), { key: 'PageUp' });
    expect(slider('Distance').getAttribute('aria-valuenow')).toBe('50');
    fireEvent.keyDown(slider('Distance'), { key: 'Home' });
    expect(slider('Distance').getAttribute('aria-valuenow')).toBe('5');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Less distance' }).disabled).toBe(
      true,
    );
    fireEvent.keyDown(slider('Distance'), { key: 'End' });
    expect(slider('Distance').getAttribute('aria-valuetext')).toBe('300 m');
    expect(screen.getByText(/^Goes \d+ m out/)).toBeTruthy();
  });

  it('previews in the simulator, and the preview follows the sliders', async () => {
    await openShape();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await tick(300);
    expect(bridge.sent.at(-1)).toMatchObject({ op: 'play', take: { id: 'shape-preview' } });
    const plays = () => bridge.sent.filter((c) => c.op === 'play').length;
    expect(plays()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Right' }));
    fireEvent.keyDown(slider('Sweep'), { key: 'ArrowUp' });
    await tick(100);
    expect(plays()).toBe(1);
    await tick(600);
    expect(plays()).toBe(2);
    expect(bridge.sent.at(-1)).toMatchObject({
      op: 'play',
      take: { shots: [{ kind: 'orbit', fromDeg: 185, toDeg: -5 }] },
    });
    // Status updates alone do not restart it.
    await tick(2000);
    expect(plays()).toBe(2);
  });

  it('rides with the aircraft or stays level, and keeps the choice for Edit', async () => {
    await openShape();
    const rides = 'Rides with the aircraft';
    expect(screen.getByRole('button', { name: rides, pressed: true })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await tick(300);
    expect(bridge.sent.at(-1)).not.toHaveProperty('take.shots.0.level');
    fireEvent.click(screen.getByRole('button', { name: 'Stays level' }));
    await tick(800);
    expect(bridge.sent.at(-1)).toHaveProperty('take.shots.0.level', true);

    // It stays picked from one move to the next, and is not offered on the ground.
    fireEvent.click(screen.getByRole('button', { name: 'Walk-around' }));
    expect(screen.queryByRole('group', { name: 'Camera' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Chase' }));
    expect(screen.getByRole('button', { name: 'Stays level', pressed: true })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Save as take…' }));
    fireEvent.submit(screen.getByLabelText('Title').closest('form')!);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Chase' }));
    fireEvent.click(screen.getByRole('button', { name: rides }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes…' }));
    fireEvent.submit(screen.getByLabelText('Title').closest('form')!);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Chase' }));
    expect(screen.getByRole('button', { name: rides, pressed: true })).toBeTruthy();
  });

  it('says why a template cannot play now, and switches templates', async () => {
    await openShape();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Roadside' }));
    await tick(1000);
    // The running preview does not follow to a take that cannot play while parked.
    expect(bridge.sent.filter((c) => c.op === 'play')).toHaveLength(1);
    expect(screen.getByText('Above 3 kt only.')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Preview' }).disabled).toBe(true);
    expect(slider('Ahead')).toBeTruthy();
  });

  it('saves a take with a title, lists it, edits it, removes it and undoes that', async () => {
    await openShape();
    fireEvent.keyDown(slider('Distance'), { key: 'PageDown' });
    fireEvent.click(screen.getByRole('button', { name: 'Save as take…' }));
    const title = screen.getByLabelText('Title');
    fireEvent.input(title, { target: { value: 'Close orbit' } });
    fireEvent.submit(title.closest('form')!);
    expect(screen.getByRole('status').textContent).toBe('Saved “Close orbit”.');
    expect(screen.getByText('Yours')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Play Close orbit' }));
    expect(bridge.sent.at(-1)).toMatchObject({
      op: 'play',
      take: { id: 'close-orbit-10', shots: [{ radius: 29 }] },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Edit Close orbit' }));
    expect(slider('Distance').getAttribute('aria-valuenow')).toBe('29');
    fireEvent.click(screen.getByRole('button', { name: 'More distance' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes…' }));
    fireEvent.submit(screen.getByLabelText('Title').closest('form')!);
    expect(screen.getAllByRole('button', { name: 'Play Close orbit' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Play Close orbit' }));
    expect(bridge.sent.at(-1)).toMatchObject({
      take: { id: 'close-orbit-10', shots: [{ radius: 30 }] },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove Close orbit' }));
    expect(screen.queryByRole('button', { name: 'Play Close orbit' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Play Close orbit' })).toBeTruthy();
    expect(
      savedLibrary(store)
        .load()
        .map((e) => e.take.title),
    ).toEqual(['Close orbit']);
  });

  it('keeps a LOD ring per aircraft, warns with it and plays with it', async () => {
    await openShape();
    // The default orbit goes 39 m out: inside the A320's automatic 70 m, outside a 30 m ring.
    expect(screen.getByText(/the 70 m ring/)).toBeTruthy();
    expect(screen.getByText('For the FlyByWire A320neo')).toBeTruthy();
    const smaller = screen.getByRole('button', { name: 'Smaller ring' });
    for (let i = 0; i < 8; i++) fireEvent.click(smaller);
    expect(screen.getByText(/the 30 m ring/)).toBeTruthy();
    expect(screen.getByText(/past 30 m the simulator draws a simpler aircraft/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(bridge.sent.at(-1)).toMatchObject({ op: 'play', maxDistanceM: 30 });

    // Another aircraft has its own ring; the first keeps its one, and so does the next session.
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.cessna);
    });
    expect(screen.getByText(/the 55 m ring/)).toBeTruthy();
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.parked);
    });
    expect(screen.getByText(/the 30 m ring/)).toBeTruthy();
    expect(savedRings(store).load()).toEqual({ 'title:FlyByWire A320neo': 30 });

    // Back on the automatic ring, the setting is forgotten.
    const larger = screen.getByRole('button', { name: 'Larger ring' });
    for (let i = 0; i < 8; i++) fireEvent.click(larger);
    expect(savedRings(store).load()).toEqual({});
  });

  it('plays an imported take closer in, unless the switch is off or the player shaped it', async () => {
    const far: Take = {
      ...PRESET_BY_ID.get('gate-orbit')!,
      id: 'far',
      title: 'Far',
      when: {},
      fit: { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5, scaleBy: 'none' },
      shots: [{ kind: 'orbit', durationSec: 9, radius: 300, height: 0, fromDeg: 0, toDeg: 90 }],
    };
    savedLibrary(store).save([
      entry('imported', far),
      entry(
        'mine',
        { ...far, id: 'far-mine', title: 'Far mine' },
        { template: 'orbit', values: { side: 'left', sliders: {} } },
      ),
    ]);
    const radius = (): unknown => {
      const sent = bridge.sent.at(-1);
      const shot = sent?.op === 'play' ? sent.take.shots[0] : undefined;
      return shot?.kind === 'orbit' ? shot.radius : null;
    };
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    expect(screen.getAllByText('Closer')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Play Far' }));
    expect(radius()).toBe(70);
    await tick(0);
    fireEvent.click(screen.getByRole('button', { name: 'Play Far mine' }));
    expect(radius()).toBe(300);
    await tick(0);

    // One take at its full distance, on this aircraft only.
    fireEvent.click(screen.getByRole('button', { name: 'Closer: Far' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play Far' }));
    expect(radius()).toBe(300);
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.cessna);
    });
    expect(screen.getByRole('button', { name: 'Closer: Far' })).toBeTruthy();
    await act(() => {
      bridge.setAircraft(FAKE_AIRCRAFT.parked);
    });
    cleanup();
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Full distance: Far' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play Far' }));
    expect(radius()).toBe(70);
    await tick(0);

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await tick(0);
    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to takes' }));
    expect(screen.queryByText('Closer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play Far' }));
    expect(radius()).toBe(300);

    // The switch is kept for the next session.
    cleanup();
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    expect(screen.queryByText('Closer')).toBeNull();
  });

  it('shows the work folder, imports its Inbox, and sets the rings in Settings', async () => {
    const mine: Take = { ...PRESET_BY_ID.get('gate-orbit')!, id: 'from-file', title: 'From file' };
    bridge.files.set('Inbox/from-file.sdtake', serializeDocument(mine));
    bridge.files.set('Inbox/notes.txt', 'not a take');
    bridge.files.set('Exports/old.sdtake', serializeDocument(mine));
    store.set('SHOT_DIRECTOR_RINGS', JSON.stringify({ v: 1, rings: { 'model:B748': 90 } }));
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await tick(0);
    // Folded, the work folder says what is in it.
    expect(screen.getByText('Inbox: 1 file')).toBeTruthy();
    unfold('Work folder');

    const steam = screen.getByLabelText<HTMLInputElement>('Steam');
    expect(steam.value).toBe(
      '%APPDATA%\\Microsoft Flight Simulator\\Packages\\shot-director\\work',
    );
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Copy the Steam path' }));
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(screen.getByLabelText('Steam · copied')).toBe(steam);
    // One path at a time: the other store's is a tap away.
    expect(screen.queryByLabelText('Microsoft Store')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Microsoft Store' }));
    expect(screen.getByLabelText<HTMLInputElement>('Microsoft Store').value).toMatch(
      /^%LOCALAPPDATA%/,
    );

    expect(screen.getByText('Inbox: 1 file · Exports: 1 file')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Import the files in the Inbox folder' }));
    await tick(0);
    expect(screen.getByText('Added “From file”.')).toBeTruthy();

    // This aircraft's ring, and the others with Reset.
    // The card names the aircraft; the ring says what it does.
    expect(screen.getByText('FlyByWire A320neo')).toBeTruthy();
    expect(screen.getByText(/^Full detail up to here/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Larger ring' }));
    expect(screen.getByText('1 ring set')).toBeTruthy();
    unfold('Other aircraft');
    expect(screen.getByText('LOD ring 90 m')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset the ring for the B748' }));
    expect(screen.queryByText('LOD ring 90 m')).toBeNull();
    await tick(0);
    expect(savedRings(store).load()).toEqual({ 'title:FlyByWire A320neo': 75 });

    fireEvent.click(screen.getByRole('button', { name: 'Back to takes' }));
    expect(screen.getByRole('button', { name: 'Play From file' })).toBeTruthy();
  });

  it('gives the module version and the Ko-fi link under About', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await tick(0);
    unfold('About');
    expect(screen.getByLabelText<HTMLInputElement>('Ko-fi').value).toBe(
      'https://ko-fi.com/clement76774',
    );
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Copy the Ko-fi link' }));
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(screen.getByLabelText('Ko-fi · copied')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy the project link' })).toBeTruthy();
  });

  it('measures the aircraft with the camera, keeps it, and forgets it', async () => {
    bridge.setAircraft(FAKE_AIRCRAFT.a32nx);
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await tick(0);
    expect(screen.getByText('37.6 m long, nose 15.8 m ahead · estimated')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Measure' }));
    expect(screen.getByText('Now: length 37.6 m, nose 15.8 m ahead (estimated).')).toBeTruthy();

    // The camera starts just outside the nose, level with it, and follows the buttons.
    fireEvent.click(screen.getByRole('button', { name: 'Show the camera' }));
    await tick(300);
    const shown = bridge.sent.at(-1);
    expect(shown).toMatchObject({
      op: 'play',
      measure: true,
      take: {
        id: 'measure-aircraft',
        shots: [
          {
            keys: [
              [0, 1, 16.8],
              [0, 1, 16.8],
            ],
          },
        ],
      },
    });
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Move the camera in 1 m' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Move the camera out 10 cm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move the camera down 20 cm' }));
    expect(screen.getByText('13.9 m ahead, 0.8 m up')).toBeTruthy();
    const sentBefore = bridge.sent.length;
    await tick(300);
    // One move for the clicks together.
    expect(bridge.sent.length).toBe(sentBefore + 1);
    expect(bridge.sent.at(-1)).toMatchObject({
      take: {
        shots: [
          {
            keys: [
              [0, 0.8, 13.9],
              [0, 0.8, 13.9],
            ],
          },
        ],
      },
    });

    // Then the tail, from behind.
    fireEvent.click(screen.getByRole('button', { name: 'Tail' }));
    await tick(300);
    expect(bridge.sent.at(-1)).toMatchObject({
      take: {
        title: 'Measuring the tail',
        shots: [
          {
            keys: [
              [0, 2.3, -22.8],
              [0, 2.3, -22.8],
            ],
          },
        ],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Move the camera out 1 m' }));
    expect(screen.getByText('Nose 13.9 m ahead · tail 23.8 m behind · length 37.7 m')).toBeTruthy();
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await tick(300);
    expect(bridge.sent.at(-1)).toEqual({ op: 'fit', lengthM: 37.7, noseM: 13.9 });
    expect(
      screen.getByText('Saved. Takes now fit the FlyByWire A320neo as measured.'),
    ).toBeTruthy();
    expect(screen.getByText('Now: length 37.7 m, nose 13.9 m ahead (measured).')).toBeTruthy();

    // Leaving puts the view back.
    const beforeBack = bridge.sent.length;
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await tick(300);
    expect(bridge.sent.slice(beforeBack)).toContainEqual({ op: 'stop' });
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByText('37.7 m long, nose 13.9 m ahead · measured')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Measure again' }));
    fireEvent.click(screen.getByRole('button', { name: 'Forget' }));
    await tick(300);
    expect(bridge.sent.at(-1)).toEqual({ op: 'fit', forget: true });
    expect(screen.getByText('Now: length 37.6 m, nose 15.8 m ahead (estimated).')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Forget' })).toBeNull();
  });

  it('keeps a shared measurement, shares it on, forgets it and undoes that', async () => {
    bridge.setAircraft({ ...FAKE_AIRCRAFT.a32nx, model: 'A20N' });
    render(<App bridge={bridge} store={store} />);
    await tick(300);

    // A code someone shared, for this aircraft and eyepoint: takes fit it at once.
    const a20n = {
      model: 'A20N',
      title: 'FlyByWire A320neo',
      eyepoint: [...FAKE_EYEPOINT] as [number, number, number],
      lengthM: 38,
      noseM: 13.6,
    };
    openImport();
    const field = screen.getByLabelText<HTMLInputElement>('Share code');
    importCode(encodeShareCode(fitFile([a20n])));
    await tick(0);
    expect(bridge.sent.at(-1)).toEqual({ op: 'fit', profiles: [a20n] });
    expect(
      screen.getByText(
        'Kept the measurement of the A20N. Takes now fit this aircraft as measured.',
      ),
    ).toBeTruthy();
    expect(field.value).toBe('');
    backToTakes();

    // Settings lists it, with Share (a code and a file) and Forget.
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await tick(0);
    unfold('Measured aircraft');
    await tick(0);
    expect(screen.getByText('FlyByWire A320neo')).toBeTruthy();
    expect(screen.getByText('38.0 m long, nose 13.6 m ahead · measured')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Share the measurement of the A20N' }));
    const code = screen.getByLabelText<HTMLInputElement>('Share code for “A20N measurement”');
    const decoded = decodeShareCode(code.value);
    expect(decoded.ok && decoded.value.kind === 'fit' && decoded.value.fit.aircraft).toEqual([
      a20n,
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Save “A20N measurement” as a file' }));
    await tick(0);
    expect(bridge.files.has('Exports/a20n-measurement.sdfit')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Forget the measurement of the A20N' }));
    await tick(300);
    expect(screen.getByText('Forgot the measurement of the A20N.')).toBeTruthy();
    expect(screen.getByText('37.6 m long, nose 15.8 m ahead · estimated')).toBeTruthy();
    expect(screen.queryByLabelText('Share code for “A20N measurement”')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await tick(300);
    expect(screen.getByText('38.0 m long, nose 13.6 m ahead · measured')).toBeTruthy();

    // An .sdfit file in the Inbox, for another aircraft: kept for when it is flown.
    bridge.files.set(
      'Inbox/c172.sdfit',
      serializeDocument(
        fitFile([{ model: 'C172', eyepoint: [0, 0.9, -0.3], lengthM: 8.3, noseM: 2.8 }]),
      ),
    );
    unfold('Work folder');
    fireEvent.click(screen.getByRole('button', { name: 'Import the files in the Inbox folder' }));
    await tick(300);
    expect(screen.getByText('Kept the measurement of the C172, for when you fly it.')).toBeTruthy();
    await tick(0); // the list is read again once the import is done
    expect(screen.getByRole('button', { name: 'Forget the measurement of the C172' })).toBeTruthy();
    expect(bridge.profiles.map((p) => p.model)).toEqual(['A20N', 'C172']);
  });

  it('says when the size of a known aircraft is unknown', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByText('Size unknown: measure it')).toBeTruthy();
  });

  it('marks the ends moved, folds the tips, and makes Save the main action while showing', async () => {
    bridge.setAircraft(FAKE_AIRCRAFT.a32nx);
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Measure' }));
    expect(screen.queryByText(/slim tip/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tips: slim noses and fins, why measure' }));
    expect(screen.getByText(/slim tip/)).toBeTruthy();

    const save = screen.getByRole('button', { name: 'Save' });
    expect(save.className).toContain('sd-btn--secondary');
    fireEvent.click(screen.getByRole('button', { name: 'Show the camera' }));
    await tick(300);
    expect(save.className).toContain('sd-btn--primary');

    // The camera starts 1 m ahead of the nose the module knows, and says how far it is from it:
    // ahead or behind only, since the game view, not that estimate, shows the skin.
    expect(screen.getByText('1.0 m ahead of the estimated nose')).toBeTruthy();
    expect(screen.getByText('estimated')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Move the camera in 1 m' }));
    expect(screen.getByText('Level with the estimated nose')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Move the camera in 10 cm' }));
    expect(screen.getByText('0.1 m behind the estimated nose')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Nose.*\(moved\)$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tail' })).toBeTruthy();
  });

  it('measures only parked', async () => {
    bridge.setAircraft({ ...FAKE_AIRCRAFT.a32nx, onGround: false, groundSpeedKt: 250 });
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Measure' }));
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Show the camera' }).disabled,
    ).toBe(true);
    expect(screen.getByText(/Park the aircraft to measure it/)).toBeTruthy();
  });

  it('makes a pack of imported takes, shares it as a code and saves it as a file', async () => {
    render(<App bridge={bridge} store={store} />);
    await tick(300);
    openImport();
    fireEvent.click(screen.getByRole('button', { name: 'Make a pack' }));
    expect(screen.getByText(/you have none yet/)).toBeTruthy();
    // Back goes to Import & share, where the pack was opened.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    for (const id of ['one', 'two']) {
      importCode(encodeShareCode({ ...PRESET_BY_ID.get('gate-orbit')!, id, title: `Take ${id}` }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Make a pack' }));
    expect(screen.getByText('Pick at least one take.')).toBeTruthy();
    // Only the player's and imported takes: no presets.
    expect(screen.queryByRole('button', { name: 'Gate orbit' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pick all' }));
    expect(screen.getByText('Give the pack a title.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Take two' }));
    fireEvent.input(screen.getByLabelText('Pack title'), { target: { value: 'My pack' } });
    fireEvent.input(screen.getByLabelText('Author (optional)'), { target: { value: 'Me' } });
    fireEvent.click(screen.getByRole('button', { name: 'No conditions' }));

    const code = screen.getByLabelText<HTMLInputElement>('Share code for “My pack”');
    const decoded = decodeShareCode(code.value);
    expect(decoded.ok && decoded.value.kind === 'pack' && decoded.value.pack).toMatchObject({
      title: 'My pack',
      author: 'Me',
      license: 'CC0-1.0',
      takes: [{ id: 'one' }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save “My pack” as a file' }));
    await tick(0);
    expect(
      screen.getByText('Saved Exports/my-pack.sdpack in Shot Director’s work folder.'),
    ).toBeTruthy();
    expect(JSON.parse(bridge.files.get('Exports/my-pack.sdpack') ?? '{}')).toMatchObject({
      format: 'shot-director/pack',
      takes: [{ id: 'one' }],
    });
  });

  it('cancels a save and goes back to the takes', async () => {
    await openShape();
    fireEvent.click(screen.getByRole('button', { name: 'Save as take…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Title')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to takes' }));
    expect(screen.getByRole('button', { name: 'Shape a take' })).toBeTruthy();
  });
});
