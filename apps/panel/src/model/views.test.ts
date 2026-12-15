import type { NamedView } from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import { mergeViewMaps, scanSteps, withView, withViewMap } from './views.ts';

const v = (name: string, index: number, role?: NamedView['role']): NamedView => ({
  name,
  type: 'fixed',
  index,
  ...(role ? { role } : {}),
});

describe('view maps', () => {
  it('replace a view in place, and move a role to the view that now has it', () => {
    const views = [v('Tail', 0, 'tail'), v('Porthole', 11, 'window-right'), v('Light', 8)];
    expect(withView(views, v('Window', 8, 'window-right'))).toEqual([
      v('Tail', 0, 'tail'),
      v('Porthole', 11),
      v('Window', 8, 'window-right'),
    ]);
    expect(withView(views, v('Belly', 3, 'belly'))).toHaveLength(4);
  });

  it('keep one map per aircraft, and drop an empty one', () => {
    const a = withViewMap([], { model: 'A310' }, [v('Tail', 0)]);
    const b = withViewMap(a, { model: 'a310' }, [v('Belly', 3)]);
    expect(b).toEqual([{ model: 'a310', views: [v('Belly', 3)] }]);
    expect(withViewMap(b, { model: 'A310' }, [])).toEqual([]);
    expect(mergeViewMaps(a, [{ title: 'X', views: [v('Y', 1)] }])).toHaveLength(2);
  });

  it('scan seats from 1 and fixed cameras from 0', () => {
    expect(
      scanSteps({ pilot: 2, instrument: 9, quickview: 8, externalQuickview: 8, fixed: 2 }),
    ).toEqual([
      { type: 'pilot', index: 1 },
      { type: 'pilot', index: 2 },
      { type: 'fixed', index: 0 },
      { type: 'fixed', index: 1 },
    ]);
    expect(scanSteps(undefined)).toEqual([]);
  });
});
