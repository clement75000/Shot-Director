import { PRESET_BY_ID, fitFile, serializeDocument } from '@shot-director/take-format';
import { render } from 'preact';
import { App } from '../components/App.tsx';
import { FAKE_AIRCRAFT, FAKE_AIRPORT, createFakeBridge } from '../fake-bridge.ts';
import { browserStore } from '../storage.ts';

/**
 * Browser preview of the panel (`pnpm --filter @shot-director/panel dev`), against a fake module.
 * The strip above the panel changes what the "simulator" is doing, to check every state of the UI
 * without starting MSFS. The panel itself is sized like the in-game window.
 */
const bridge = createFakeBridge();

function Controls() {
  const buttons: [string, () => void][] = [
    [
      'Parked',
      () => {
        bridge.setAircraft(FAKE_AIRCRAFT.parked);
      },
    ],
    [
      'Taxiing',
      () => {
        bridge.setAircraft(FAKE_AIRCRAFT.taxi);
      },
    ],
    [
      'Flying',
      () => {
        bridge.setAircraft(FAKE_AIRCRAFT.flying);
      },
    ],
    [
      'A32NX',
      () => {
        bridge.setAircraft(FAKE_AIRCRAFT.a32nx);
      },
    ],
    [
      'Cessna',
      () => {
        bridge.setAircraft(FAKE_AIRCRAFT.cessna);
      },
    ],
    [
      'A310',
      () => {
        bridge.setAircraft(FAKE_AIRCRAFT.a310);
      },
    ],
    [
      'No flight',
      () => {
        bridge.setAircraft(null);
      },
    ],
    [
      'Sim off',
      () => {
        bridge.setConnected(false);
      },
    ],
    [
      'Sim on',
      () => {
        bridge.setConnected(true);
      },
    ],
    [
      'Pick a view',
      () => {
        bridge.pickView();
      },
    ],
    [
      'No airport',
      () => {
        bridge.setAirport(null);
      },
    ],
    [
      'Schiphol',
      () => {
        bridge.setAirport(FAKE_AIRPORT);
      },
    ],
    [
      'Cue: gear up',
      () => {
        bridge.trigger('gearUp');
      },
    ],
    [
      'Cue: 1,000 ft',
      () => {
        bridge.trigger('climb');
      },
    ],
    // The work folder (Settings, Import Inbox files): what a player would drop in Inbox.
    [
      'Inbox: add a take',
      () => {
        const preset = PRESET_BY_ID.get('gate-orbit');
        if (!preset) return;
        const n = [...bridge.files.keys()].filter((k) => k.startsWith('Inbox/')).length + 1;
        const take = { ...preset, id: `from-inbox-${String(n)}`, title: `From Inbox ${String(n)}` };
        bridge.files.set(`Inbox/from-inbox-${String(n)}.sdtake`, serializeDocument(take));
      },
    ],
    [
      'Inbox: add a measurement',
      () => {
        const fit = fitFile([
          { model: 'A20N', eyepoint: [0, 1.33, 15.83], lengthM: 38, noseM: 13.6 },
        ]);
        bridge.files.set('Inbox/a20n-measurement.sdfit', serializeDocument(fit));
      },
    ],
    [
      'Inbox: add a broken file',
      () => {
        bridge.files.set('Inbox/broken.sdtake', '{ "format": "shot-director/take"');
      },
    ],
    [
      'Inbox: empty it',
      () => {
        for (const k of [...bridge.files.keys()])
          if (k.startsWith('Inbox/')) bridge.files.delete(k);
      },
    ],
  ];
  return (
    <div class="preview-controls">
      {buttons.map(([label, onClick]) => (
        <button key={label} type="button" onClick={onClick}>
          {label}
        </button>
      ))}
    </div>
  );
}

const controls = document.getElementById('preview-controls');
const mount = document.getElementById('sd-mount');
if (controls) render(<Controls />, controls);
if (mount) render(<App bridge={bridge} store={browserStore(window.localStorage)} />, mount);
