import { ALONG_STEPS_M, UP_STEP_M, type MeasureEnd } from '../model/measure.ts';

interface Props {
  readonly end: MeasureEnd;
  /** Moves the camera in (towards the middle of the aircraft) by `m`, out when `m` < 0. */
  readonly onIn: (m: number) => void;
  /** Moves it up by `m`, down when `m` < 0. */
  readonly onUp: (m: number) => void;
}

type Way = 'left' | 'right' | 'up' | 'down';

/** An arrow, drawn with borders (the sim's fonts lack arrows); two for a big step. */
function Arrow({ way, double = false }: { way: Way; double?: boolean }) {
  return (
    <span class="sd-arrows" aria-hidden="true">
      <span class={`sd-arrow sd-arrow--${way}`} />
      {double && <span class={`sd-arrow sd-arrow--${way}`} />}
    </span>
  );
}

const STEP_LABEL = (m: number): string =>
  m >= 1 ? `${String(m)} m` : `${String(Math.round(m * 100))} cm`;

/**
 * The camera's moves, laid out like the drawing above (nose to the right): ◀ and ▶ move it the way
 * they point, ▲ and ▼ up and down. Which way is "in" depends on the end: at the nose, in is to the
 * left (back along the fuselage); at the tail, to the right.
 */
export function MeasurePad({ end, onIn, onUp }: Props) {
  // Moving right goes in at the tail, out at the nose.
  const rightIsIn = end === 'tail';
  const [coarse, fine] = ALONG_STEPS_M;
  const along = (way: 'left' | 'right', m: number, double: boolean) => {
    const goesIn = (way === 'right') === rightIsIn;
    return (
      <button
        type="button"
        class={`sd-btn sd-btn--secondary sd-pad-btn${double ? ' sd-pad-btn--coarse' : ''}`}
        aria-label={`Move the camera ${goesIn ? 'in' : 'out'} ${STEP_LABEL(m)}`}
        onClick={() => {
          onIn(goesIn ? m : -m);
        }}
      >
        {way === 'left' && <Arrow way="left" double={double} />}
        <span class="sd-pad-text">
          <span class="sd-pad-step">{STEP_LABEL(m)}</span>
          <span class="sd-pad-way">{goesIn ? 'in' : 'out'}</span>
        </span>
        {way === 'right' && <Arrow way="right" double={double} />}
      </button>
    );
  };
  const vertical = (way: 'up' | 'down') => (
    <button
      type="button"
      class="sd-btn sd-btn--secondary sd-pad-btn sd-pad-btn--vertical"
      aria-label={`Move the camera ${way} ${STEP_LABEL(UP_STEP_M)}`}
      onClick={() => {
        onUp(way === 'up' ? UP_STEP_M : -UP_STEP_M);
      }}
    >
      <Arrow way={way} />
      <span class="sd-pad-step">{STEP_LABEL(UP_STEP_M)}</span>
    </button>
  );
  return (
    <div class="sd-pad" role="group" aria-label="Move the camera">
      <div class="sd-pad-side">
        {along('left', coarse, true)}
        {along('left', fine, false)}
      </div>
      <div class="sd-pad-middle">
        {vertical('up')}
        {vertical('down')}
      </div>
      <div class="sd-pad-side">
        {along('right', fine, false)}
        {along('right', coarse, true)}
      </div>
    </div>
  );
}
