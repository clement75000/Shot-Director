import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { CameraSpot, MeasureEnd, Measurement } from '../model/measure.ts';

/**
 * Measure's drawings (docs/ux-flows.md, "Measure the aircraft"), seen from the side with the nose
 * to the right, like Shape's preview:
 * - the whole aircraft, the two cameras at its ends and the length between them;
 * - the end being measured, close up: the nose (or tail) where the module puts it now, the camera,
 *   where it looks, and a ruler in metres and tenths from that end, so each step can be seen.
 *   That end is only the saved (or estimated) value, which measuring is there to correct, so it is
 *   drawn as a dashed outline and labelled: the game view, not the drawing, says where the skin is.
 */

/** Until the panel's width is known. */
const DEFAULT_W = 300;
/** The most pixels a metre takes in the close-up, however wide the panel. */
const MAX_PX_PER_M = 60;
const ZOOM_H = 104;
const STRIP_H = 40;
const PAD = 12;

interface Props {
  readonly end: MeasureEnd;
  readonly measurement: Measurement;
  /** Where the module puts the nose now (ahead of the reference point) and the length, metres. */
  readonly noseM: number;
  readonly lengthM: number;
  /** Whether noseM and lengthM were measured and saved, rather than estimated from the size. */
  readonly saved: boolean;
  /** Where the camera started at each end: level with the tip it looks at. */
  readonly start: Measurement;
}

interface Drawn extends Props {
  readonly w: number;
}

const fmt = (n: number): string => n.toFixed(1);

/** The aircraft from tail to nose, the two cameras, and the length they measure. */
function Strip({ end, measurement, noseM, lengthM, w: W }: Drawn) {
  const tailM = noseM - lengthM;
  const lo = Math.min(tailM, measurement.tail.alongM) - 1;
  const hi = Math.max(noseM, measurement.nose.alongM) + 1;
  const s = (W - 2 * PAD) / (hi - lo || 1);
  const x = (m: number): number => PAD + (m - lo) * s;
  const y = STRIP_H / 2 + 1;
  const body = Math.max(3, Math.min(6, lengthM * s * 0.08));
  const cam = (e: MeasureEnd) => {
    const at = x(measurement[e].alongM);
    return (
      <g class={`sd-gauge-cam${e === end ? ' sd-gauge-cam--on' : ''}`}>
        <line x1={at} y1={y - body - 6} x2={at} y2={y + body + 6} />
        <circle cx={at} cy={y} r={e === end ? 5 : 4} />
      </g>
    );
  };
  return (
    <svg class="sd-gauge-strip" width={W} height={STRIP_H} aria-hidden="true">
      {/* Fuselage with a fin at the tail: the module's nose and length. */}
      <path
        class="sd-gauge-body"
        d={`M ${fmt(x(tailM))} ${fmt(y - body * 2.2)} L ${fmt(x(tailM + lengthM * 0.12))} ${fmt(y - body / 2)} L ${fmt(x(noseM - lengthM * 0.06))} ${fmt(y - body / 2)} Q ${fmt(x(noseM))} ${fmt(y - body / 2)} ${fmt(x(noseM))} ${fmt(y + body / 4)} Q ${fmt(x(noseM))} ${fmt(y + body / 2)} ${fmt(x(noseM - lengthM * 0.06))} ${fmt(y + body / 2)} L ${fmt(x(tailM + lengthM * 0.08))} ${fmt(y + body / 2)} Z`}
      />
      <line
        class="sd-gauge-dim"
        stroke-dasharray="3 3"
        x1={x(measurement.tail.alongM)}
        y1={STRIP_H - 6}
        x2={x(measurement.nose.alongM)}
        y2={STRIP_H - 6}
      />
      {cam('tail')}
      {cam('nose')}
    </svg>
  );
}

/** The end being measured, close up, with the camera and a ruler from where the end is now. */
function Zoom({ end, measurement, noseM, lengthM, saved, start, w: W }: Drawn) {
  const spot: CameraSpot = measurement[end];
  // The end as the module knows it, level with where the camera started (the tip's height).
  const tipAlong = end === 'nose' ? noseM : noseM - lengthM;
  const tipUp = start[end].upM;
  // Outwards: ahead of the nose, behind the tail. Positive: the camera is outside.
  const out = end === 'nose' ? 1 : -1;
  const offM = (spot.alongM - tipAlong) * out;
  const halfM = Math.max(2.5, Math.abs(offM) + 0.8, Math.abs(spot.upM - tipUp) + 0.6);
  const s = Math.min((W / 2 - PAD) / halfM, MAX_PX_PER_M);
  const cx = W / 2;
  const cy = ZOOM_H / 2 - 10;
  const x = (along: number): number => cx + (along - tipAlong) * s;
  const yUp = (up: number): number => Math.max(8, Math.min(ZOOM_H - 26, cy - (up - tipUp) * s));

  // The fuselage's end: a rounded nose cone, or a tail cone that sweeps up, by the aircraft's size.
  // Drawn no taller than the view: past that, a close-up of a big nose reads as a wall.
  const dia = Math.min(Math.max(1, Math.min(6, lengthM * 0.1)) * s, ZOOM_H * 0.9);
  const tip = x(tipAlong);
  const inward = -out; // the fuselage is on this side of the tip
  const back = tip + inward * Math.max(W, dia * 3);
  const d =
    end === 'nose'
      ? `M ${fmt(back)} ${fmt(cy - dia * 0.75)} Q ${fmt(tip + inward * dia * 0.35)} ${fmt(cy - dia * 0.7)} ${fmt(tip)} ${fmt(cy)} Q ${fmt(tip + inward * dia * 0.2)} ${fmt(cy + dia * 0.3)} ${fmt(back)} ${fmt(cy + dia * 0.3)} Z`
      : `M ${fmt(back)} ${fmt(cy - dia * 0.25)} L ${fmt(tip + inward * dia * 0.4)} ${fmt(cy - dia * 0.1)} L ${fmt(tip)} ${fmt(cy)} L ${fmt(tip + inward * dia * 0.2)} ${fmt(cy + dia * 0.25)} Q ${fmt(tip + inward * dia * 1.2)} ${fmt(cy + dia * 0.9)} ${fmt(back)} ${fmt(cy + dia * 0.75)} Z`;

  // The camera, looking at the end along the axis.
  const camX = x(spot.alongM);
  const camY = yUp(spot.upM);
  const look = inward; // it looks towards the aircraft
  const body = `M ${fmt(camX - 7)} ${fmt(camY - 6)} h 14 v 12 h -14 Z`;
  const lens = `M ${fmt(camX + look * 7)} ${fmt(camY - 3)} L ${fmt(camX + look * 13)} ${fmt(camY - 7)} L ${fmt(camX + look * 13)} ${fmt(camY + 7)} L ${fmt(camX + look * 7)} ${fmt(camY + 3)} Z`;

  // A ruler under it, in metres from the end: labels at least 36 px apart, tenths when they fit.
  const labelEveryM = [1, 2, 5, 10, 20].find((m) => m * s >= 36) ?? 50;
  const tenths = s * 0.1 >= 4;
  const ticks: { key: number; x: number; size: number; label: string | null }[] = [];
  const step = tenths ? 1 : 10; // in tenths of a metre
  const reach = Math.floor((W / 2 / s) * 10);
  for (let n = -reach - (-reach % step); n <= reach; n += step) {
    const metre = n % 10 === 0;
    const labelled = metre && (n / 10) % labelEveryM === 0;
    ticks.push({
      key: n,
      x: cx + (n / 10) * s,
      size: labelled ? 9 : metre ? 6 : 3,
      label: labelled ? (n === 0 ? '0' : `${String(Math.abs(n / 10))} m`) : null,
    });
  }
  const rulerY = ZOOM_H - 22;

  return (
    <svg class="sd-gauge-zoom" width={W} height={ZOOM_H} aria-hidden="true">
      <path class="sd-gauge-body sd-gauge-body--known" d={d} stroke-dasharray="5 4" />
      <line class="sd-gauge-tip" x1={tip} y1={12} x2={tip} y2={rulerY} stroke-dasharray="3 3" />
      <text
        class="sd-gauge-tip-label"
        x={tip + inward * 4}
        y={10}
        text-anchor={inward < 0 ? 'end' : 'start'}
      >
        {saved ? 'saved' : 'estimated'}
      </text>
      <line
        class="sd-gauge-sight"
        stroke-dasharray="4 3"
        x1={camX + look * 13}
        y1={camY}
        x2={look > 0 ? W : 0}
        y2={camY}
      />
      <path class="sd-gauge-cam-body" d={body} />
      <path class="sd-gauge-cam-body" d={lens} />
      <line class="sd-gauge-rule" x1={0} y1={rulerY} x2={W} y2={rulerY} />
      {ticks.map((t) => (
        <line
          key={t.key}
          class="sd-gauge-tick"
          x1={t.x}
          y1={rulerY}
          x2={t.x}
          y2={rulerY + t.size}
        />
      ))}
      {ticks.map((t) =>
        t.label === null ? null : (
          <text
            key={`l${String(t.key)}`}
            class="sd-gauge-label"
            x={t.x}
            y={ZOOM_H - 3}
            text-anchor="middle"
          >
            {t.label}
          </text>
        ),
      )}
      <line class="sd-gauge-cam-mark" x1={camX} y1={rulerY - 6} x2={camX} y2={rulerY + 8} />
    </svg>
  );
}

/**
 * How far the camera is from where the module puts the end: "0.4 m behind the saved nose". Only
 * ahead or behind: whether the camera is inside or outside the skin is what the game view shows,
 * and the saved value is the one being corrected.
 */
export function offsetLabel(
  end: MeasureEnd,
  spot: CameraSpot,
  noseM: number,
  lengthM: number,
  saved: boolean,
): string {
  const tipAlong = end === 'nose' ? noseM : noseM - lengthM;
  const off = Math.round((spot.alongM - tipAlong) * 10) / 10;
  const name = `the ${saved ? 'saved' : 'estimated'} ${end}`;
  if (off === 0) return `Level with ${name}`;
  return `${Math.abs(off).toFixed(1)} m ${off > 0 ? 'ahead of' : 'behind'} ${name}`;
}

/**
 * Both drawings, as wide as the panel. Coherent GT may not scale an SVG's viewBox, so the width is
 * read from the page and the drawings are made to it.
 */
export function MeasureGauge(props: Props & { readonly caption?: ComponentChildren }) {
  const box = useRef<HTMLElement>(null);
  const [w, setW] = useState(DEFAULT_W);
  // On each new drawing (the status comes four times a second): cheap, and follows a resize.
  useEffect(() => {
    const width = box.current?.clientWidth ?? 0;
    if (width > 0 && Math.abs(width - 8 - w) >= 1) setW(Math.max(200, width - 8));
  }, [w, props]);
  const { caption, ...drawn } = props;
  return (
    <figure class="sd-gauge" ref={box}>
      <Strip {...drawn} w={w} />
      <Zoom {...drawn} w={w} />
      {caption}
    </figure>
  );
}
