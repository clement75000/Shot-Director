import { cuesLeft } from '../model/cues.ts';
import type { Status } from '../protocol.ts';

interface Props {
  readonly status: Status | null;
  readonly silent: boolean;
  readonly onDisarm: () => void;
}

type Tone = 'ok' | 'wait' | 'bad';

/**
 * One line: is everything connected, and what is the aircraft doing. Only the connection state is
 * announced: the line itself changes with the ground speed, several times a second in flight.
 */
export function StatusHeader({ status, silent, onDisarm }: Props) {
  const director = silent ? undefined : status?.director;
  const { tone, text, state } = describe(status, silent);
  return (
    // A problem is said in full: only the in-flight line, which changes with the speed, is cut.
    <header class={`sd-header${tone === 'ok' ? '' : ' sd-header--wrap'}`}>
      <span class={`sd-dot sd-dot--${tone}`} aria-hidden="true" />
      <span class="sd-header-text">{text}</span>
      <span class="sd-visually-hidden" aria-live="polite">
        {state}
        {director?.armed === true && ' Cues armed.'}
      </span>
      {director?.armed === true && (
        <span class="sd-armed">
          <span class="sd-armed-pill">Armed · {String(cuesLeft(director))} left</span>
          <button type="button" class="sd-btn sd-btn--secondary" onClick={onDisarm}>
            Disarm
          </button>
        </span>
      )}
    </header>
  );
}

function describe(
  status: Status | null,
  silent: boolean,
): { tone: Tone; text: string; state: string } {
  if (silent) {
    return {
      tone: 'bad',
      text: 'The Shot Director module is not answering. Is the package installed?',
      state: 'No answer from the Shot Director module.',
    };
  }
  if (!status) return { tone: 'wait', text: 'Connecting…', state: 'Connecting.' };
  if (!status.sim.connected) {
    return {
      tone: 'wait',
      text: 'Waiting for the simulator…',
      state: 'Waiting for the simulator.',
    };
  }
  const a = status.aircraft;
  if (!a) return { tone: 'wait', text: 'Load a flight to film it.', state: 'No flight loaded.' };
  const where = a.onGround ? 'On the ground' : 'In flight';
  return {
    tone: 'ok',
    text: `${a.title} · ${where} · ${String(Math.round(a.groundSpeedKt))} kt`,
    state: `Connected. ${a.title}, ${where.toLowerCase()}.`,
  };
}
