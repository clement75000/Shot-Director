import type { Status } from '../protocol.ts';

interface Props {
  readonly status: Status | null;
  readonly silent: boolean;
}

/** One line: is everything connected, and what is the aircraft doing. */
export function StatusHeader({ status, silent }: Props) {
  const { tone, text } = describe(status, silent);
  return (
    <header class="sd-header" aria-live="polite">
      <span class={`sd-dot sd-dot--${tone}`} aria-hidden="true" />
      <span class="sd-header-text">{text}</span>
    </header>
  );
}

function describe(
  status: Status | null,
  silent: boolean,
): { tone: 'ok' | 'wait' | 'bad'; text: string } {
  if (silent || !status) {
    return silent
      ? {
          tone: 'bad',
          text: 'The Shot Director module is not answering. Is the package installed?',
        }
      : { tone: 'wait', text: 'Connecting…' };
  }
  if (!status.sim.connected) return { tone: 'wait', text: 'Waiting for the simulator…' };
  const a = status.aircraft;
  if (!a) return { tone: 'wait', text: 'Load a flight to film it.' };
  const where = a.onGround ? 'On the ground' : 'In flight';
  return { tone: 'ok', text: `${a.title} · ${where} · ${String(Math.round(a.groundSpeedKt))} kt` };
}
