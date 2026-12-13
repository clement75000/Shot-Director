import { render } from 'preact';
import { App } from '../components/App.tsx';
import { FAKE_AIRCRAFT, createFakeBridge } from '../fake-bridge.ts';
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
      'Cessna',
      () => {
        bridge.setAircraft(FAKE_AIRCRAFT.cessna);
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
