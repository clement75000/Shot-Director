/**
 * While a text field in a toolbar panel has focus, the simulator must stop treating key presses
 * as its own bindings (or typing "W" would move the camera). MSFS panels tell it through Coherent.
 * Outside the simulator (preview, tests) there is no Coherent and this does nothing.
 */
interface CoherentLike {
  trigger(event: string, ...args: unknown[]): unknown;
}

const coherent = (): CoherentLike | null => {
  const candidate = (globalThis as { Coherent?: unknown }).Coherent;
  return typeof candidate === 'object' && candidate !== null && 'trigger' in candidate
    ? (candidate as CoherentLike)
    : null;
};

export function setSimInputFocus(fieldId: string, focused: boolean): void {
  const c = coherent();
  if (!c) return;
  if (focused) c.trigger('FOCUS_INPUT_FIELD', fieldId, '', '', '', false);
  else c.trigger('UNFOCUS_INPUT_FIELD', fieldId);
}
