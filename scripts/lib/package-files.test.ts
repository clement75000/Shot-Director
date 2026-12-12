import { describe, expect, it } from 'vitest';
import {
  fileTime,
  isVersion,
  layoutJson,
  manifestJson,
  MINIMUM_GAME_VERSION,
  simVersion,
  sourceHash,
} from './package-files.ts';

describe('fileTime', () => {
  it('counts 100 ns ticks since 1601', () => {
    expect(fileTime(new Date(0))).toBe(116_444_736_000_000_000n);
    expect(fileTime(new Date(1))).toBe(116_444_736_000_010_000n);
  });
});

describe('layoutJson', () => {
  const date = new Date(Date.UTC(2026, 11, 13));

  it('lists the files sorted, without layout.json and manifest.json, with exact dates', () => {
    const text = layoutJson(
      [
        { path: 'modules/shot-director.wasm', size: 10 },
        { path: 'manifest.json', size: 1 },
        { path: 'InGamePanels/InGamePanel_ShotDirector.spb', size: 20 },
        { path: 'layout.json', size: 1 },
        { path: 'html_ui/InGamePanels/ShotDirector/ShotDirector.html', size: 30 },
      ],
      date,
    );
    const paths = [...text.matchAll(/"path": "([^"]+)"/g)].map((m) => m[1]);
    expect(paths).toEqual([
      'InGamePanels/InGamePanel_ShotDirector.spb',
      'html_ui/InGamePanels/ShotDirector/ShotDirector.html',
      'modules/shot-director.wasm',
    ]);
    // The 64-bit date is written whole (JSON.parse would round it).
    expect(text).toContain(`"date": ${fileTime(date).toString()}`);
    expect(JSON.parse(text)).toHaveProperty('content.length', 3);
  });
});

describe('versions', () => {
  it('accepts releases and pre-releases', () => {
    expect(isVersion('1.2.3')).toBe(true);
    expect(isVersion('0.1.0-dev.4f2a9c1')).toBe(true);
    expect(isVersion('v1.2.3')).toBe(false);
    expect(isVersion('1.2')).toBe(false);
  });

  it('gives the simulator a plain x.y.z', () => {
    expect(simVersion('0.1.0-beta.2')).toBe('0.1.0');
    expect(() => simVersion('latest')).toThrow('Not a version');
  });
});

describe('manifestJson', () => {
  it('writes the version, the size padded to 20 digits and the minimum game version', () => {
    const manifest: unknown = JSON.parse(manifestJson('0.2.0-beta.1', 12345));
    expect(manifest).toMatchObject({
      title: 'Shot Director',
      package_version: '0.2.0',
      minimum_game_version: MINIMUM_GAME_VERSION,
      total_package_size: '00000000000000012345',
      release_notes: { neutral: { LastUpdate: '0.2.0-beta.1' } },
    });
  });
});

describe('sourceHash', () => {
  it('ignores line endings', () => {
    expect(sourceHash('a\r\nb\n')).toBe(sourceHash('a\nb\n'));
    expect(sourceHash('a')).not.toBe(sourceHash('b'));
  });
});
