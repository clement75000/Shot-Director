// After `tsc -p tsconfig.build.json`:
//   - the declarations keep the sources' `./x.ts` imports (tsc rewrites them in .js only), so
//     they become `./x.js`, which every TypeScript version resolves;
//   - the repository's licence (GPL-3.0-only) is copied in for the published package. It is
//     ignored by git, so the repository keeps one copy.
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
for (const name of readdirSync(dist)) {
  if (!name.endsWith('.d.ts')) continue;
  const file = new URL(name, dist);
  const text = readFileSync(file, 'utf8');
  writeFileSync(file, text.replace(/(from\s+['"]\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1.js$2'));
}
copyFileSync(new URL('../../../LICENSE', import.meta.url), new URL('../LICENSE', import.meta.url));
