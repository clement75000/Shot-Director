import { useEffect, useState } from 'preact/hooks';
import type { Bridge } from '../bridge.ts';
import type { Status } from '../protocol.ts';

/** After this long without a status, the panel says the module is missing. */
export const MODULE_SILENT_MS = 4000;

/** The module's latest status, and whether it has gone silent. */
export function useStatus(bridge: Bridge): { status: Status | null; silent: boolean } {
  const [status, setStatus] = useState<Status | null>(null);
  const [silent, setSilent] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setSilent(true);
      }, MODULE_SILENT_MS);
    };
    const unsubscribe = bridge.onStatus((next) => {
      setStatus(next);
      setSilent(false);
      arm();
    });
    arm();
    void bridge.send({ op: 'status' });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [bridge]);

  return { status, silent };
}
