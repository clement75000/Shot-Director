import type { FitProfile, ShareableDocument } from '@shot-director/take-format';
import { useEffect, useState } from 'preact/hooks';
import { keptKey, keptName, keptSize, shareableFit } from '../model/fits.ts';
import type { KeptProfile } from '../protocol.ts';
import { Notice } from './Notice.tsx';
import { ShareCode, type SaveResult } from './ShareCode.tsx';
import { ActionIcon } from './Icons.tsx';

interface Said {
  readonly ok: boolean;
  readonly text: string;
}

interface Props {
  /** Lists the measurements the module keeps. Keep it stable (useCallback). */
  readonly onList: () => Promise<readonly KeptProfile[] | { readonly error: string }>;
  readonly onForget: (profile: KeptProfile) => Promise<Said>;
  /** Keeps measurements again (Undo after Forget). */
  readonly onKeep: (profiles: readonly FitProfile[]) => Promise<Said>;
  readonly onSave: (doc: ShareableDocument) => Promise<SaveResult>;
  /** Changes when the list may have changed elsewhere (Measure, an import): it is read again. */
  readonly version: string;
}

/**
 * The aircraft measured (docs/ux-flows.md, "Share a measurement"): each with Share, for a code or
 * an `.sdfit` file others import to skip measuring, and Forget, with Undo.
 */
export function KeptMeasurements({ onList, onForget, onKeep, onSave, version }: Props) {
  const [list, setList] = useState<readonly KeptProfile[] | { readonly error: string } | null>(
    null,
  );
  const [sharing, setSharing] = useState<string | null>(null);
  const [message, setMessage] = useState<(Said & { readonly undo?: () => void }) | null>(null);
  const [reads, setReads] = useState(0);

  useEffect(() => {
    let live = true;
    void onList().then((result) => {
      if (live) setList(result);
    });
    return () => {
      live = false;
    };
  }, [onList, version, reads]);

  const reread = (): void => {
    setReads((n) => n + 1);
  };

  const forget = (profile: KeptProfile): void => {
    setMessage(null);
    if (sharing === keptKey(profile)) setSharing(null);
    void onForget(profile).then((result) => {
      reread();
      if (!result.ok) {
        setMessage(result);
        return;
      }
      setMessage({
        ok: true,
        text: `Forgot the measurement of the ${keptName(profile)}.`,
        undo: () => {
          setMessage(null);
          void onKeep([profile]).then((kept) => {
            reread();
            if (!kept.ok) setMessage(kept);
          });
        },
      });
    });
  };

  const profiles = list !== null && !('error' in list) ? list : [];
  const shared = profiles.find((p) => keptKey(p) === sharing);
  const file = shared ? shareableFit(shared) : null;

  return (
    <div class="sd-settings-kept" role="group" aria-label="Measured aircraft">
      {list === null ? (
        <p class="sd-row-empty">Reading the measurements…</p>
      ) : 'error' in list ? (
        <p class="sd-row-empty">{list.error}</p>
      ) : list.length === 0 ? (
        <p class="sd-row-empty">
          None yet. Measure this aircraft, or import a measurement someone shared (a code, or an
          .sdfit file in the Inbox).
        </p>
      ) : (
        <ul class="sd-rows" aria-label="Measured aircraft">
          {list.map((p) => {
            const key = keptKey(p);
            const name = keptName(p);
            return (
              <li key={key} class="sd-row">
                <div class="sd-row-text">
                  <span class="sd-row-label">
                    {p.title !== undefined && p.model !== undefined && p.model !== '' ? (
                      <>
                        <span>{p.title}</span> <span class="sd-muted">({name})</span>
                      </>
                    ) : (
                      name
                    )}
                  </span>
                  <span class="sd-row-hint">{keptSize(p)}</span>
                </div>
                <div class="sd-row-control">
                  <button
                    type="button"
                    class="sd-btn sd-btn--secondary sd-btn--square"
                    aria-pressed={sharing === key}
                    aria-label={`Share the measurement of the ${name}`}
                    title={`Share the measurement of the ${name}`}
                    onClick={() => {
                      setMessage(null);
                      setSharing(sharing === key ? null : key);
                    }}
                  >
                    <ActionIcon kind="share" />
                  </button>
                  <button
                    type="button"
                    class="sd-btn sd-btn--secondary sd-btn--square"
                    aria-label={`Forget the measurement of the ${name}`}
                    title={`Forget the measurement of the ${name}`}
                    onClick={() => {
                      forget(p);
                    }}
                  >
                    <ActionIcon kind="forget" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {file &&
        (file.ok ? (
          <ShareCode
            doc={file.file}
            onSave={onSave}
            onClose={() => {
              setSharing(null);
            }}
          />
        ) : (
          <p class="sd-note sd-note--bad" role="status">
            {file.error}
          </p>
        ))}
      {message && (
        <Notice text={message.text} tone={message.ok ? 'ok' : 'bad'} undo={message.undo} />
      )}
    </div>
  );
}
