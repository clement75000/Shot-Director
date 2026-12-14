import type { Take } from '@shot-director/take-format';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { availability } from '../model/library.ts';
import {
  ALONG_STEPS_M,
  MEASURE_ENDS,
  MEASURE_ID,
  UP_STEP_M,
  alongLabel,
  measureTake,
  measuredFit,
  movedIn,
  movedUp,
  startMeasurement,
  type MeasureEnd,
  type Measurement,
} from '../model/measure.ts';
import type { Status } from '../protocol.ts';

export interface MeasureResult {
  readonly ok: boolean;
  readonly text: string;
}

interface Props {
  readonly status: Status | null;
  /** The aircraft, as the player knows it (e.g. "A20N"); `null` while none is known. */
  readonly aircraft: string | null;
  /** Shows the measuring camera (a play with `measure`). */
  readonly onShow: (take: Take) => void;
  readonly onStop: () => void;
  readonly onSave: (fit: { lengthM: number; noseM: number }) => Promise<MeasureResult>;
  readonly onForget: () => Promise<MeasureResult>;
  readonly onClose: () => void;
}

/** How long the buttons must rest before the camera moves (several clicks make one move). */
export const MEASURE_MOVE_DELAY_MS = 150;

const END_TITLES: Record<MeasureEnd, string> = { nose: 'Nose', tail: 'Tail' };
const STEPS: readonly { readonly m: number; readonly label: string }[] = [
  { m: ALONG_STEPS_M[0], label: '1 m' },
  { m: ALONG_STEPS_M[1], label: '10 cm' },
];

const metres = (m: number): string => `${m.toFixed(1)} m`;

/**
 * Measure the aircraft (docs/ux-flows.md): Shot Director's camera looks along the fuselage at the
 * nose, then the tail, and the player moves it until it just touches each. The module keeps the
 * result for this aircraft and fits every take to it.
 */
export function MeasureView({
  status,
  aircraft,
  onShow,
  onStop,
  onSave,
  onForget,
  onClose,
}: Props) {
  const plane = status?.aircraft ?? null;
  const [measurement, setMeasurement] = useState<Measurement | null>(() => startMeasurement(plane));
  // The aircraft's nose may come a moment after the screen opens.
  const fresh = startMeasurement(plane);
  if (measurement === null && fresh !== null) setMeasurement(fresh);
  const [end, setEnd] = useState<MeasureEnd>('nose');
  const [message, setMessage] = useState<MeasureResult | null>(null);
  const [busy, setBusy] = useState(false);

  const take = useMemo(
    () => (measurement === null ? null : measureTake(end, measurement[end])),
    [measurement, end],
  );
  const showing = status?.playing?.takeId === MEASURE_ID;
  const playable = take === null ? null : availability(take, status);

  // While the camera shows, it follows the buttons once they rest.
  const takeJson = useMemo(() => (take === null ? null : JSON.stringify(take)), [take]);
  const [sentJson, setSentJson] = useState<string | null>(null);
  const onShowRef = useRef(onShow);
  useEffect(() => {
    onShowRef.current = onShow;
  });
  useEffect(() => {
    if (!showing || take === null || sentJson === takeJson) return;
    const timer = setTimeout(() => {
      setSentJson(takeJson);
      onShowRef.current(take);
    }, MEASURE_MOVE_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [showing, sentJson, takeJson, take]);
  // Leaving the screen puts the view back.
  const showingRef = useRef(showing);
  const onStopRef = useRef(onStop);
  useEffect(() => {
    showingRef.current = showing;
    onStopRef.current = onStop;
  });
  useEffect(
    () => () => {
      if (showingRef.current) onStopRef.current();
    },
    [],
  );

  const show = (): void => {
    if (take === null) return;
    setSentJson(takeJson);
    onShow(take);
  };
  const moveIn = (m: number): void => {
    if (measurement !== null) {
      setMeasurement({ ...measurement, [end]: movedIn(measurement[end], end, m) });
    }
  };
  const moveUp = (m: number): void => {
    if (measurement !== null) {
      setMeasurement({ ...measurement, [end]: movedUp(measurement[end], m) });
    }
  };
  const fit = measurement === null ? null : measuredFit(measurement);
  const finish = (result: Promise<MeasureResult>): void => {
    setBusy(true);
    setMessage(null);
    void result.then((r) => {
      setBusy(false);
      setMessage(r);
    });
  };

  const now =
    plane?.lengthM !== undefined && plane.noseM !== undefined
      ? `Now: length ${metres(plane.lengthM)}, nose ${alongLabel(plane.noseM)} (${plane.fit === 'measured' ? 'measured' : 'estimated'}).`
      : null;
  const spot = measurement === null ? null : measurement[end];

  return (
    <section class="sd-shape sd-measure" aria-label="Measure the aircraft">
      <div class="sd-shape-head">
        <h2 class="sd-shape-title">
          {aircraft === null ? 'Measure the aircraft' : `Measure the ${aircraft}`}
        </h2>
        <button type="button" class="sd-btn sd-btn--secondary" onClick={onClose}>
          Back
        </button>
      </div>
      <div class="sd-shape-body">
        <p class="sd-muted sd-settings-text">
          Takes line up with the aircraft’s nose and tail. Shot Director guesses them from its size;
          measure them with the camera so close shots hit them.
        </p>
        {now !== null && (
          <p class="sd-measure-now" role="status">
            {now}
          </p>
        )}
        {measurement === null || spot === null ? (
          <p class="sd-note" role="status">
            Waiting for the aircraft…
          </p>
        ) : (
          <>
            <div class="sd-side">
              <span class="sd-label">Measure</span>
              <div class="sd-segmented" role="group" aria-label="End of the aircraft">
                {MEASURE_ENDS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    class={`sd-seg${end === e ? ' sd-seg--on' : ''}`}
                    aria-pressed={end === e}
                    onClick={() => {
                      setEnd(e);
                    }}
                  >
                    {END_TITLES[e]}
                  </button>
                ))}
              </div>
            </div>
            <p class="sd-muted sd-settings-text">
              {end === 'nose'
                ? 'The camera looks back at the nose. Move it in until it goes inside the nose (the view changes at once), then out until it is just outside. Up and Down put it level with the tip. If it passes beside a slim tip (a spinner), stop where the tip is level with the camera.'
                : 'The camera looks forward at the tail. Move it in until it goes inside the tail, then out until it is just outside. Up and Down put it level with the end of the tail: if it passes under or over the tail, move it up or down. If it passes beside a thin fin, stop where the fin’s end is level with the camera.'}
            </p>
            <div
              class="sd-measure-row"
              role="group"
              aria-label="Move the camera along the aircraft"
            >
              {STEPS.map((s) => (
                <button
                  key={`in-${s.label}`}
                  type="button"
                  class="sd-btn sd-btn--secondary sd-measure-btn"
                  aria-label={`Move the camera in ${s.label}`}
                  onClick={() => {
                    moveIn(s.m);
                  }}
                >
                  In {s.label}
                </button>
              ))}
              {[...STEPS].reverse().map((s) => (
                <button
                  key={`out-${s.label}`}
                  type="button"
                  class="sd-btn sd-btn--secondary sd-measure-btn"
                  aria-label={`Move the camera out ${s.label}`}
                  onClick={() => {
                    moveIn(-s.m);
                  }}
                >
                  Out {s.label}
                </button>
              ))}
            </div>
            <div class="sd-measure-row" role="group" aria-label="Move the camera up or down">
              <button
                type="button"
                class="sd-btn sd-btn--secondary sd-measure-btn"
                aria-label="Move the camera down 20 cm"
                onClick={() => {
                  moveUp(-UP_STEP_M);
                }}
              >
                Down
              </button>
              <button
                type="button"
                class="sd-btn sd-btn--secondary sd-measure-btn"
                aria-label="Move the camera up 20 cm"
                onClick={() => {
                  moveUp(UP_STEP_M);
                }}
              >
                Up
              </button>
              <span class="sd-measure-spot" aria-live="polite">
                {alongLabel(spot.alongM)}, {metres(spot.upM)} up
              </span>
            </div>
            <p class="sd-measure-result" role="status">
              {fit === null
                ? 'The tail must be at least 1 m behind the nose, and the aircraft at most 120 m long.'
                : `Nose ${alongLabel(fit.noseM)} · tail ${alongLabel(measurement.tail.alongM)} · length ${metres(fit.lengthM)}`}
            </p>
          </>
        )}
        {playable !== null && !playable.playable && (
          <p class="sd-take-reason">{playable.reason} Park the aircraft to measure it.</p>
        )}
        {message && (
          <p class={message.ok ? 'sd-note sd-note--ok' : 'sd-note sd-note--bad'} role="status">
            {message.text}
          </p>
        )}
      </div>
      <div class="sd-shape-actions">
        {showing ? (
          <button type="button" class="sd-btn sd-btn--secondary" onClick={onStop}>
            Hide the camera
          </button>
        ) : (
          <button
            type="button"
            class="sd-btn sd-btn--primary"
            disabled={!playable?.playable}
            onClick={show}
          >
            Show the camera
          </button>
        )}
        <button
          type="button"
          class="sd-btn sd-btn--secondary"
          disabled={fit === null || busy}
          onClick={() => {
            if (fit !== null) finish(onSave(fit));
          }}
        >
          Save
        </button>
        {plane?.fit === 'measured' && (
          <button
            type="button"
            class="sd-btn sd-btn--secondary"
            disabled={busy}
            onClick={() => {
              finish(onForget());
            }}
          >
            Forget
          </button>
        )}
      </div>
    </section>
  );
}
