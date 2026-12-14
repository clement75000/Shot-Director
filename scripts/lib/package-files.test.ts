import { describe, expect, it } from 'vitest';
import {
  fileTime,
  isVersion,
  layoutJson,
  manifestJson,
  MINIMUM_GAME_VERSION,
  missingWasmExports,
  REQUIRED_WASM_EXPORTS,
  simVersion,
  sourceHash,
  unsupportedWasmFeatures,
  wasmExportNames,
  wasmTargetFeatures,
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

describe('missingWasmExports', () => {
  it('accepts a module exporting everything the loader calls', () => {
    expect(missingWasmExports([...REQUIRED_WASM_EXPORTS, 'other'])).toEqual([]);
  });

  it('names what a module linked with --export-dynamic alone lacks', () => {
    const exports = ['memory', '__indirect_function_table', 'module_init', 'module_deinit'];
    expect(missingWasmExports(exports)).toEqual(['malloc', 'free', '__wasm_call_ctors']);
  });
});

describe('wasmExportNames', () => {
  const header = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const name = (n: string): number[] => [n.length, ...new TextEncoder().encode(n)];
  const exportEntry = (n: string, kind: number, index: number): number[] => [
    ...name(n),
    kind,
    index,
  ];
  const section = (id: number, payload: number[]): number[] => [id, payload.length, ...payload];

  it('reads the export section, after skipping other sections', () => {
    const exports = [2, ...exportEntry('module_init', 0, 3), ...exportEntry('memory', 2, 0)];
    const bytes = Uint8Array.from([
      ...header,
      ...section(1, [0x01, 0x60, 0x00, 0x00]), // type section: one () -> () signature
      ...section(7, exports),
    ]);
    expect(wasmExportNames(bytes)).toEqual(['module_init', 'memory']);
  });

  it('reads multi-byte LEB128 sizes', () => {
    const long = 'x'.repeat(200);
    const payload = [1, 0xc8, 0x01, ...new TextEncoder().encode(long), 0, 0];
    const bytes = Uint8Array.from([...header, 7, 0xcd, 0x01, ...payload]);
    expect(wasmExportNames(bytes)).toEqual([long]);
  });

  it('returns no names without an export section, and refuses other files', () => {
    expect(wasmExportNames(Uint8Array.from(header))).toEqual([]);
    expect(() => wasmExportNames(Uint8Array.from([0x7f, 0x45, 0x4c, 0x46]))).toThrow(/not a WASM/);
  });
});

describe('wasmTargetFeatures', () => {
  const header = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const name = (n: string): number[] => [n.length, ...new TextEncoder().encode(n)];
  const custom = (n: string, payload: number[]): number[] => {
    const body = [...name(n), ...payload];
    return [0, body.length, ...body];
  };

  it('reads the target_features section, after skipping other custom sections', () => {
    const features = [2, 0x2b, ...name('bulk-memory'), 0x2b, ...name('sign-ext')];
    const bytes = Uint8Array.from([
      ...header,
      ...custom('producers', [0]),
      ...custom('target_features', features),
    ]);
    expect(wasmTargetFeatures(bytes)).toEqual(['+bulk-memory', '+sign-ext']);
  });

  it('returns no features without the section', () => {
    expect(wasmTargetFeatures(Uint8Array.from(header))).toEqual([]);
  });
});

describe('unsupportedWasmFeatures', () => {
  it('accepts what the SDK clang uses', () => {
    expect(unsupportedWasmFeatures(['+bulk-memory'])).toEqual([]);
    expect(unsupportedWasmFeatures([])).toEqual([]);
  });

  it('names what clang 17 adds by default, and ignores disallowed features', () => {
    const clang17 = ['+bulk-memory', '+mutable-globals', '+sign-ext', '-atomics'];
    expect(unsupportedWasmFeatures(clang17)).toEqual(['mutable-globals', 'sign-ext']);
  });

  it('counts required features as used', () => {
    expect(unsupportedWasmFeatures(['=simd128'])).toEqual(['simd128']);
  });
});
