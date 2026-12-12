// Builds the toolbar panel for the sim's browser (Coherent GT): one script, one stylesheet and the
// page, in dist/. The script is lowered to ES2015 and then parsed as strict ES2015 with acorn, so
// syntax or regular expressions the sim cannot run fail the build instead of a blank panel.
// Usage: node build.ts            build dist/
//        node build.ts --serve    browser preview with a fake module on http://localhost:5190
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';
import * as esbuild from 'esbuild';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const dist = here('./dist/');
const serve = process.argv.includes('--serve');

const common: esbuild.BuildOptions = {
  bundle: true,
  format: 'iife',
  target: 'es2015',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  legalComments: 'eof',
  logLevel: 'info',
  loader: { '.css': 'css' },
};

/** Fails when the bundle is not plain ES2015 (what Coherent GT runs). */
export function assertEs2015(file: string): void {
  try {
    parse(readFileSync(file, 'utf8'), { ecmaVersion: 2015, sourceType: 'script' });
  } catch (e) {
    throw new Error(`${file} is not ES2015, the sim's browser would not run it: ${String(e)}`);
  }
}

mkdirSync(dist, { recursive: true });

if (serve) {
  copyFileSync(here('./src/dev/preview.html'), `${dist}index.html`);
  const context = await esbuild.context({
    ...common,
    entryPoints: {
      preview: here('./src/dev/preview.tsx'),
      'shot-director': here('./src/styles.css'),
    },
    outdir: dist,
    sourcemap: true,
  });
  const { port } = await context.serve({ servedir: dist, port: 5190 });
  console.log(`Panel preview: http://localhost:${String(port)}/`);
} else {
  await esbuild.build({
    ...common,
    entryPoints: { 'shot-director': here('./src/main.tsx') },
    outdir: dist,
    minify: true,
  });
  await esbuild.build({
    ...common,
    entryPoints: { 'shot-director': here('./src/styles.css') },
    outdir: dist,
    minify: true,
  });
  copyFileSync(here('./src/ShotDirector.html'), `${dist}ShotDirector.html`);
  assertEs2015(`${dist}shot-director.js`);
  console.log('Panel built: dist/ShotDirector.html, shot-director.js (ES2015), shot-director.css');
}
