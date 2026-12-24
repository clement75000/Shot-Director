import {
  SPOT_RANGE_M,
  distanceText,
  distanceToRunway,
  distanceToSpot,
  spotTake,
  type Airport,
  type AirportSpot,
  type RunwaySpots,
  type Take,
} from '@shot-director/take-format';
import type { Bridge } from '../bridge.ts';
import { useAirport, type AirportState } from '../hooks/use-airport.ts';
import { availability } from '../model/library.ts';
import type { Status } from '../protocol.ts';
import { PlayButton } from './PlayButton.tsx';
import { ScreenHeader } from './ScreenHeader.tsx';
import { Section } from './Section.tsx';

interface Props {
  readonly bridge: Bridge;
  readonly status: Status | null;
  /** Past this distance the simulator draws a simpler aircraft. */
  readonly ringM: number;
  /** The take whose Play was pressed, until the module answers. */
  readonly startingId: string | null;
  readonly onPlay: (take: Take) => void;
  readonly onClose: () => void;
}

/** Cameras beside the runways around the aircraft, placed from the simulator's own airport data. */
export function SpotsView({ bridge, status, ringM, startingId, onPlay, onClose }: Props) {
  const connected = status?.sim.connected === true;
  const aircraft = connected ? status.aircraft : null;
  const state = useAirport(
    bridge,
    aircraft !== null,
    aircraft?.position,
    aircraft?.onGround === false ? aircraft.headingDeg : undefined,
  );
  return (
    <div class="sd-shape sd-spots">
      <ScreenHeader title="Airport spots" onBack={onClose} />
      <div class="sd-shape-body">
        {!connected ? (
          <p class="sd-empty">Waiting for the simulator.</p>
        ) : !aircraft ? (
          <p class="sd-empty">Load a flight: the spots are beside the runways around you.</p>
        ) : state.kind === 'found' ? (
          <Found
            state={state}
            status={status}
            ringM={ringM}
            startingId={startingId}
            onPlay={onPlay}
          />
        ) : (
          <p class="sd-empty" role="status">
            {said(state)}
          </p>
        )}
      </div>
    </div>
  );
}

function said(state: Exclude<AirportState, { kind: 'found' }>): string {
  switch (state.kind) {
    case 'looking':
      return 'Looking for the airport…';
    case 'none':
      return 'No airport within 10 km. Spots show up as you get near one.';
    case 'failed':
      return state.text;
  }
}

function Found({
  state,
  status,
  ringM,
  startingId,
  onPlay,
}: Pick<Props, 'ringM' | 'startingId' | 'onPlay'> & {
  readonly state: Extract<AirportState, { kind: 'found' }>;
  readonly status: Status;
}) {
  const { airport, runways, ground } = state;
  const position = status.aircraft?.position;
  return (
    <>
      <p class="sd-spots-airport">
        <span class="sd-spots-name">{airport.name || airport.icao}</span>
        <span class="sd-chip">{airport.icao}</span>
      </p>
      <p class="sd-muted sd-spots-note">
        A spot plays while you are within {SPOT_RANGE_M} m of it.
        {ringM < SPOT_RANGE_M &&
          ` Beyond ${String(ringM)} m the simulator draws a simpler aircraft.`}
      </p>
      {runways.map((r, i) => (
        <Section
          key={r.name}
          title={`Runway ${r.name}`}
          collapsible
          defaultOpen={i === 0}
          summary={position ? `${distanceText(distanceToRunway(position, r.runway))} away` : ''}
        >
          <Spots
            airport={airport}
            runway={r}
            ground={ground}
            status={status}
            startingId={startingId}
            onPlay={onPlay}
          />
        </Section>
      ))}
    </>
  );
}

function Spots({
  airport,
  runway,
  ground,
  status,
  startingId,
  onPlay,
}: Pick<Props, 'startingId' | 'onPlay'> & {
  readonly airport: Airport;
  readonly runway: RunwaySpots;
  readonly ground: ReadonlyMap<string, number> | null;
  readonly status: Status;
}) {
  return (
    <ul class="sd-rows">
      {runway.spots.map((spot) => (
        <SpotRow
          key={spot.id}
          airport={airport}
          spot={spot}
          ground={ground}
          status={status}
          starting={startingId === spot.id}
          onPlay={onPlay}
        />
      ))}
    </ul>
  );
}

function SpotRow({
  airport,
  spot,
  ground,
  status,
  starting,
  onPlay,
}: Pick<Props, 'onPlay'> & {
  readonly airport: Airport;
  readonly spot: AirportSpot;
  readonly ground: ReadonlyMap<string, number> | null;
  readonly status: Status;
  readonly starting: boolean;
}) {
  const metres = ground?.get(spot.id);
  const take = metres === undefined ? null : spotTake(airport, spot, metres);
  const fits = take
    ? availability(take, status)
    : {
        playable: false,
        reason: ground ? 'The simulator gave no ground height here.' : 'Measuring the ground…',
      };
  const reason = 'reason' in fits ? fits.reason : null;
  const position = status.aircraft?.position;
  const active = status.playing?.takeId === spot.id;
  const reasonId = `sd-reason-${spot.id}`;
  return (
    <li class={`sd-row sd-spot${reason === null ? '' : ' sd-take--off'}`}>
      <PlayButton
        title={spot.title}
        disabled={reason !== null}
        starting={starting}
        reasonId={reason === null ? undefined : reasonId}
        onPlay={() => {
          if (take) onPlay(take);
        }}
      />
      <div class="sd-take-text">
        <div class="sd-take-head">
          <span class="sd-take-title">{spot.title}</span>
          {active && <span class="sd-chip sd-chip--on">Playing</span>}
          {reason === null && position && metres !== undefined && (
            <span class="sd-take-length">
              {distanceText(distanceToSpot(position, spot, metres))}
            </span>
          )}
        </div>
        {reason === null ? (
          <span class="sd-muted sd-take-desc">{spot.description}</span>
        ) : (
          <span class="sd-take-reason" id={reasonId}>
            {reason}
          </span>
        )}
      </div>
    </li>
  );
}
