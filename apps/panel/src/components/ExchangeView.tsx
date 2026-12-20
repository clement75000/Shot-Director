import type { FitFile, Take, ViewsFile } from '@shot-director/take-format';
import { useEffect, useState } from 'preact/hooks';
import { ImportCode } from './ImportCode.tsx';
import { ScreenHeader } from './ScreenHeader.tsx';
import type { FolderList } from './SettingsView.tsx';
import { ActionIcon } from './Icons.tsx';

interface Props {
  readonly onImport: (takes: readonly Take[]) => void;
  readonly onImportFit: (fit: FitFile) => Promise<{ readonly ok: boolean; readonly text: string }>;
  readonly onImportViews: (views: ViewsFile) => void;
  readonly onInbox: () => Promise<{ readonly ok: boolean; readonly text: string }>;
  /** Lists the work folder (stable: read on opening and after an import). */
  readonly onList: () => Promise<FolderList | { readonly error: string }>;
  readonly model: string | undefined;
  readonly onPack: () => void;
  readonly onClose: () => void;
}

const files = (n: number): string => (n === 0 ? 'empty' : `${String(n)} file${n === 1 ? '' : 's'}`);

/**
 * Import & share: everything that moves takes in and out of the library, off the library page,
 * which keeps its room for the takes. A share code or the Inbox's files come in; a pack goes out
 * (a single take is shared from its row).
 */
export function ExchangeView({
  onImport,
  onImportFit,
  onImportViews,
  onInbox,
  onList,
  model,
  onPack,
  onClose,
}: Props) {
  const [inbox, setInbox] = useState<string | undefined>(undefined);
  const list = (): Promise<void> =>
    onList().then((result) => {
      setInbox('error' in result ? undefined : files(result.inbox.length));
    });
  // Read on opening (`onList` is stable); an import reads it again.
  useEffect(() => {
    void onList().then((result) => {
      setInbox('error' in result ? undefined : files(result.inbox.length));
    });
  }, [onList]);

  return (
    <section class="sd-shape sd-exchange" aria-label="Import and share">
      <ScreenHeader title="Import & share" onBack={onClose} />
      <div class="sd-shape-body">
        <p class="sd-muted sd-settings-text">
          Paste a code someone shared, or import the .sdtake, .sdpack, .sdfit and .sdviews files in
          the work folder’s Inbox (Settings shows where it is).
        </p>
        <ImportCode
          onImport={onImport}
          onImportFit={onImportFit}
          onImportViews={onImportViews}
          onInbox={() =>
            onInbox().then((result) => {
              void list();
              return result;
            })
          }
          model={model}
          inboxCount={inbox}
        />
        <h3 class="sd-label sd-settings-section">Share several takes</h3>
        <p class="sd-muted sd-settings-text">
          To share one take, use Share on its row. A pack puts several in one code or file.
        </p>
        <button type="button" class="sd-btn sd-btn--secondary" onClick={onPack}>
          <ActionIcon kind="pack" />
          Make a pack
        </button>
      </div>
    </section>
  );
}
