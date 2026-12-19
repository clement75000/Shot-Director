import { describe, expect, it } from 'vitest';
import { buildDate, buildName, describeBuild } from './version.ts';

describe('build names', () => {
  it('names CI builds as App-Installer does', () => {
    expect(buildName('0.1.0-dev.173.b7d18a0')).toBe('dev-173-b7d18a0');
    expect(buildName('0.1.0-stable.177.e1a2ae0')).toBe('stable-177-e1a2ae0');
  });

  it('keeps release and local names', () => {
    expect(buildName('0.1.0')).toBe('0.1.0');
    expect(buildName('0.1.0-beta.1')).toBe('0.1.0-beta.1');
    expect(buildName('0.1.0-local')).toBe('0.1.0-local');
  });

  it('dates a build like App-Installer, and leaves out a date it cannot read', () => {
    expect(buildDate('2026-12-19T12:00:00')).toBe('Dec 19, 2026');
    expect(buildDate('not a date')).toBeUndefined();
    expect(describeBuild('0.1.0-dev.173.b7d18a0', '2026-12-19T12:00:00')).toBe(
      'dev-173-b7d18a0 · Dec 19, 2026',
    );
    expect(describeBuild('0.1.0-dev.173.b7d18a0', undefined)).toBe('dev-173-b7d18a0');
  });
});
