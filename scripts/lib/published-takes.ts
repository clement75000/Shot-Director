import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BUILT_IN_TAKES,
  FORMAT_VERSION,
  PACK_FORMAT,
  serializeDocument,
  type Pack,
} from '../../packages/take-format/src/index.ts';

/**
 * The takes the package carries as files, in `takes/`, for other apps on the same computer (Sim
 * Pilot lists them): the built-in ones, which the panel otherwise holds only in its bundle, and
 * the packs of this repo. The panel itself doesn't read them.
 */
export const BUILT_IN_FILE = 'built-in.sdpack';

export const builtInPack = (): Pack => ({
  format: PACK_FORMAT,
  version: FORMAT_VERSION,
  title: 'Shot Director',
  author: 'Shot Director',
  license: 'CC0-1.0',
  takes: [...BUILT_IN_TAKES],
});

/** File name to text, for the package's `takes/` folder. `packsDir` holds `<name>/<name>.sdpack`. */
export function publishedTakes(packsDir: string): Map<string, string> {
  const files = new Map([[BUILT_IN_FILE, serializeDocument(builtInPack())]]);
  for (const folder of readdirSync(packsDir, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    const name = `${folder.name}.sdpack`;
    if (files.has(name)) throw new Error(`A pack can't be called ${folder.name}.`);
    files.set(name, readFileSync(join(packsDir, folder.name, name), 'utf8'));
  }
  return files;
}
