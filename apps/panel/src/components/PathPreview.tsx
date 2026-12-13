import type { ShapeSize, TakeTrace, Vec3 } from '@shot-director/take-format';

interface Props {
  readonly trace: TakeTrace;
  readonly size: ShapeSize;
  /** The LOD ring, metres. */
  readonly ringM: number;
}

const W = 160;
const H = 136;
const PAD = 10;

/** A point on screen from a point in the aircraft frame. */
type Axes = (p: Vec3) => readonly [number, number];

interface View {
  readonly name: string;
  readonly label: string;
  /** The two aircraft axes drawn: right and up on screen. */
  readonly axes: Axes;
  /** The aircraft as line segments, in the same axes. */
  readonly outline: readonly (readonly [Vec3, Vec3])[];
}

function views(s: ShapeSize): readonly View[] {
  const tail = s.noseM - s.lengthM;
  const half = s.wingspanM / 2;
  const wingZ = s.noseM - s.lengthM * 0.45;
  const stab = s.wingspanM * 0.17;
  return [
    {
      name: 'top',
      label: 'Seen from above, nose up',
      axes: ([x, , z]) => [x, z],
      outline: [
        [
          [0, 0, tail],
          [0, 0, s.noseM],
        ],
        [
          [-half, 0, wingZ],
          [half, 0, wingZ],
        ],
        [
          [-stab, 0, tail + s.lengthM * 0.06],
          [stab, 0, tail + s.lengthM * 0.06],
        ],
      ],
    },
    {
      name: 'side',
      label: 'Seen from the side, nose right',
      axes: ([, y, z]) => [z, y],
      outline: [
        [
          [0, 0, tail],
          [0, 0, s.noseM],
        ],
        [
          [0, 0, tail + s.lengthM * 0.12],
          [0, s.lengthM * 0.2, tail],
        ],
      ],
    },
  ];
}

/** Fits everything drawn into the view, the same scale on both axes. */
function projector(view: View, points: readonly Vec3[]) {
  const all = [...points, ...view.outline.flat()].map(view.axes);
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const scale = Math.min((W - 2 * PAD) / (maxX - minX || 1), (H - 2 * PAD) / (maxY - minY || 1));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const at = (p: Vec3): readonly [number, number] => {
    const [x, y] = view.axes(p);
    return [W / 2 + (x - cx) * scale, H / 2 - (y - cy) * scale];
  };
  return { at, scale, origin: at([0, 0, 0]) };
}

const xy = ([x, y]: readonly [number, number]): string => `${x.toFixed(1)},${y.toFixed(1)}`;

function PreviewView({ view, trace, ringM }: { view: View; trace: TakeTrace; ringM: number }) {
  const points = trace.shots.flatMap((s) => [...s.points, ...(s.target ? [s.target] : [])]);
  const { at, scale, origin } = projector(view, points);
  const targets = trace.shots.flatMap((s) => (s.target ? [s.target] : []));
  return (
    <svg class="sd-preview-view" width={W} height={H} role="img" aria-label={view.label}>
      <circle
        class="sd-preview-ring"
        cx={origin[0]}
        cy={origin[1]}
        r={ringM * scale}
        fill="none"
        stroke-dasharray="4 4"
      />
      {view.outline.map(([a, b], i) => {
        const [x1, y1] = at(a);
        const [x2, y2] = at(b);
        return <line key={i} class="sd-preview-aircraft" x1={x1} y1={y1} x2={x2} y2={y2} />;
      })}
      {targets.map((t, i) => {
        const [x, y] = at(t);
        return <circle key={`t${String(i)}`} class="sd-preview-target" cx={x} cy={y} r={2.5} />;
      })}
      {trace.shots.map((s) => {
        const first = s.points[0];
        const last = s.points.at(-1);
        if (!first || !last) return null;
        const [sx, sy] = at(first);
        const [ex, ey] = at(last);
        return (
          <g key={s.shot}>
            <polyline
              class="sd-preview-path"
              fill="none"
              points={s.points.map((p) => xy(at(p))).join(' ')}
            />
            <circle class="sd-preview-start" cx={sx} cy={sy} r={4} />
            <circle class="sd-preview-end" cx={ex} cy={ey} r={4} />
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Where the camera goes, drawn from above and from the side (the panel cannot show the simulator's
 * picture). Hollow dot: the start; filled dot: the end; dashed circle: the LOD ring.
 */
export function PathPreview({ trace, size, ringM }: Props) {
  return (
    <figure class="sd-preview" aria-label="Camera path">
      <div class="sd-preview-views">
        {views(size).map((v) => (
          <PreviewView key={v.name} view={v} trace={trace} ringM={ringM} />
        ))}
      </div>
      <figcaption class="sd-muted sd-preview-key">
        Hollow dot: start · filled dot: end · dashed: the {ringM} m ring
      </figcaption>
    </figure>
  );
}
