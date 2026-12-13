// First: the sim's browser lacks some functions the other modules call while loading.
import './polyfills.ts';
import { render } from 'preact';
import { createCommBusBridge, type Bridge, type RegisterCommBusListener } from './bridge.ts';
import { App } from './components/App.tsx';
import { memoryStore, simStore } from './storage.ts';

/**
 * Entry point inside the simulator. The page (ShotDirector.html) loads the sim's scripts first:
 * /JS/common.js defines UIElement and checkAutoload, /JS/Services/CommBus.js defines
 * RegisterCommBusListener. The panel is a stateless remote: everything it shows comes from the
 * WASM module, so closing it loses nothing and a playing take carries on.
 */
interface SimGlobals {
  UIElement?: typeof HTMLElement;
  RegisterCommBusListener?: RegisterCommBusListener;
  checkAutoload?: () => void;
}

const sim = globalThis as unknown as SimGlobals;
const Base: typeof HTMLElement = sim.UIElement ?? HTMLElement;

class ShotDirectorPanel extends Base {
  private bridge: Bridge | null = null;
  private mount: HTMLElement | null = null;

  connectedCallback(): void {
    const parent = Base.prototype as { connectedCallback?: () => void };
    parent.connectedCallback?.call(this);
    this.mount = this.querySelector<HTMLElement>('#sd-mount');
    const register = sim.RegisterCommBusListener;
    if (!this.mount) return;
    if (!register) {
      this.mount.textContent = 'Shot Director: the simulator’s CommBus is not available.';
      return;
    }
    this.bridge = createCommBusBridge(register);
    // Without the sim's DataStorage (it should always be there), takes last until the panel closes.
    render(<App bridge={this.bridge} store={simStore() ?? memoryStore()} />, this.mount);
  }

  disconnectedCallback(): void {
    if (this.mount) render(null, this.mount);
    this.bridge?.dispose();
    this.bridge = null;
    const parent = Base.prototype as { disconnectedCallback?: () => void };
    parent.disconnectedCallback?.call(this);
  }
}

if (!window.customElements.get('ingamepanel-shot-director')) {
  window.customElements.define('ingamepanel-shot-director', ShotDirectorPanel);
}
sim.checkAutoload?.();
