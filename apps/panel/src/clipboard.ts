/**
 * Copies a text field's whole value to the clipboard. The simulator's browser (Coherent GT) has no
 * `navigator.clipboard`, but `execCommand('copy')` reaches the Windows clipboard from a selected
 * field (checked live in MSFS 2020). Returns whether it worked. On success the field lets go of
 * the focus, so the simulator gets its keys back; otherwise it stays selected for Ctrl+C.
 */
export function copyField(field: HTMLInputElement): boolean {
  field.focus();
  field.select();
  let copied = false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- the only copy Coherent GT has
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  if (copied) field.blur();
  return copied;
}
