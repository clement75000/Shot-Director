import type { Take } from '@shot-director/take-format';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { availability } from '../model/library.ts';
import {
  MEASURE_ENDS,
  MEASURE_ID,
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
import { MeasureGauge, offsetLabel } from './MeasureGauge.tsx';
import { MeasurePad } from './MeasurePad.tsx';
import { ScreenHeader } from './ScreenHeader.tsx';
import { Segmented } from './Segmented.tsx';
import { ActionIcon } from './Icons.tsx';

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
/** What to do at each end, then the tips for unusual shapes (shown on request). */
const END_HELP: Record<MeasureEnd, { readonly how: string; readonly tips: string }> = {
  nose: {
    how: 'The camera looks back at the nose. Move it in until it goes inside the nose (the view changes at once), then out until it is just outside. Up and Down put it level with the tip.',
    tips: 'If it passes beside a slim tip (a spinner), stop where the tip is level with the camera.',
  },
  tail: {
    how: 'The camera looks forward at the tail. Move it in until it goes inside the tail, then out until it is just outside. Up and Down put it level with the end of the tail.',
    tips: 'If it passes under or over the tail, move it up or down. If it passes beside a thin fin, stop where the fin’s end is level with the camera.',
  },
};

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
  /** Where the camera started: level with the tips, for the drawing. */
  const [startAt, setStartAt] = useState<Measurement | null>(() => startMeasurement(plane));
  // The aircraft's nose may come a moment after the screen opens.
  const fresh = startMeasurement(plane);
  if (measurement === null && fresh !== null) {
    setMeasurement(fresh);
    setStartAt(fresh);
  }
  const [end, setEnd] = useState<MeasureEnd>('nose');
  const [message, setMessage] = useState<MeasureResult | null>(null);
  const [busy, setBusy] = useState(false);
  /** The ends the player has moved the camera at: ✓ on their button. */
  const [moved, setMoved] = useState<Readonly<Record<MeasureEnd, boolean>>>({
    nose: false,
    tail: false,
  });
  const [tips, setTips] = useState(false);
  const markMoved = (): void => {
    if (!moved[end]) setMoved({ ...moved, [end]: true });
  };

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
      markMoved();
    }
  };
  const moveUp = (m: number): void => {
    if (measurement !== null) {
      setMeasurement({ ...measurement, [end]: movedUp(measurement[end], m) });
      markMoved();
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
  const result =
    measurement === null
      ? ''
      : fit === null
        ? 'The tail must be at least 1 m behind the nose, and the aircraft at most 120 m long.'
        : `Nose ${alongLabel(fit.noseM)} · tail ${alongLabel(measurement.tail.alongM)} · length ${metres(fit.lengthM)}`;

  return (
    <section class="sd-shape sd-measure" aria-label="Measure the aircraft">
      <ScreenHeader
        title={aircraft === null ? 'Measure the aircraft' : `Measure the ${aircraft}`}
        onBack={onClose}
        backLabel="Back"
      />
      <div class="sd-shape-body">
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
              <Segmented<MeasureEnd>
                label="End of the aircraft"
                value={end}
                options={MEASURE_ENDS.map((e) => ({
                  value: e,
                  label: END_TITLES[e],
                  extra: moved[e] ? (
                    <span class="sd-done">
                      <span aria-hidden="true"> ✓</span>
                      <span class="sd-visually-hidden"> (moved)</span>
                    </span>
                  ) : undefined,
                }))}
                onChange={setEnd}
              />
            </div>
            <p class="sd-muted sd-settings-text">
              {END_HELP[end].how} {tips && END_HELP[end].tips}
            </p>
            {tips && (
              <p class="sd-muted sd-settings-text">
                Takes line up with the aircraft’s nose and tail. Shot Director guesses them from its
                size; measuring them with the camera makes close shots hit them.
              </p>
            )}
            <button
              type="button"
              class="sd-btn sd-btn--link"
              aria-expanded={tips}
              onClick={() => {
                setTips(!tips);
              }}
            >
              {tips ? 'Hide the tips' : 'Tips: slim noses and fins, why measure'}
            </button>
            {plane?.noseM !== undefined && plane.lengthM ? (
              <MeasureGauge
                end={end}
                measurement={measurement}
                start={startAt ?? measurement}
                noseM={plane.noseM}
                lengthM={plane.lengthM}
                saved={plane.fit === 'measured'}
                caption={
                  <figcaption class="sd-measure-result">
                    <span role="status">{result}</span>
                  </figcaption>
                }
              />
            ) : (
              <p class="sd-measure-result" role="status">
                {result}
              </p>
            )}
            <div class="sd-measure-readout">
              <span class="sd-measure-spot" aria-live="polite">
                {alongLabel(spot.alongM)}, {metres(spot.upM)} up
              </span>
              {plane?.noseM !== undefined && plane.lengthM ? (
                <span class="sd-muted sd-measure-offset">
                  {offsetLabel(end, spot, plane.noseM, plane.lengthM, plane.fit === 'measured')}
                </span>
              ) : null}
            </div>
            <MeasurePad end={end} onIn={moveIn} onUp={moveUp} />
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
            <ActionIcon kind="hide" />
            Hide the camera
          </button>
        ) : (
          <button
            type="button"
            class="sd-btn sd-btn--primary"
            disabled={!playable?.playable}
            onClick={show}
          >
            <ActionIcon kind="show" />
            Show the camera
          </button>
        )}
        <button
          type="button"
          class={`sd-btn ${showing ? 'sd-btn--primary' : 'sd-btn--secondary'}`}
          disabled={fit === null || busy}
          onClick={() => {
            if (fit !== null) finish(onSave(fit));
          }}
        >
          <ActionIcon kind="save" />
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
            <ActionIcon kind="forget" />
            Forget
          </button>
        )}
      </div>
    </section>
  );
}
