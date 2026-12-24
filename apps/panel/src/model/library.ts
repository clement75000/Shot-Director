import {
  BUILT_IN_TAKES,
  fitTo,
  takeDurationSec,
  takeForAircraft,
  takeMismatch,
  type SequenceStep,
  type ShapeValues,
  type Take,
  type TemplateId,
} from '@shot-director/take-format';
import type { EndReason, Status } from '../protocol.ts';

/**
 * The panel's pure logic, kept out of the components: what can play now and why not, grouping,
 * formatting, and how an ended take is reported.
 */
export type TakeSource = 'preset' | 'imported' | 'mine';

/** How a take was shaped, so the player can open it in Shape again. */
export interface ShapeRecipe {
  readonly template: TemplateId;
  readonly values: ShapeValues;
}

/** One step of a sequence, with the name the editor lists it by. */
export interface SequenceRecipeStep {
  readonly label: string;
  readonly step: SequenceStep;
}

/** How a sequence was made, so the player can open it in Sequence again, step by step. */
export interface SequenceRecipe {
  readonly steps: readonly SequenceRecipeStep[];
  /** Seconds the camera glides between camera moves; 0 cuts. */
  readonly blendSec: number;
}

export interface LibraryEntry {
  /** Unique in the library: source and take id. */
  readonly key: string;
  readonly source: TakeSource;
  readonly take: Take;
  readonly shape?: ShapeRecipe;
  readonly sequence?: SequenceRecipe;
}

export type Availability =
  { readonly playable: true } | { readonly playable: false; readonly reason: string };

export type Group = 'ground' | 'air' | 'anywhere';
export const GROUP_ORDER: readonly Group[] = ['ground', 'air', 'anywhere'];
export const GROUP_LABELS: Readonly<Record<Group, string>> = {
  ground: 'On the ground',
  air: 'In flight',
  anywhere: 'Anywhere',
};

export const entry = (
  source: TakeSource,
  take: Take,
  shape?: ShapeRecipe,
  sequence?: SequenceRecipe,
): LibraryEntry => ({
  key: `${source}:${take.id}`,
  source,
  take,
  ...(shape ? { shape } : {}),
  ...(sequence ? { sequence } : {}),
});

/** The takes that come with the add-on: in every library, so neither saved, shared nor removed. */
export const BUILT_IN_ENTRIES: readonly LibraryEntry[] = BUILT_IN_TAKES.map((t) =>
  entry('preset', t),
);

export function groupOf(take: Take): Group {
  if (take.when.onGround === true) return 'ground';
  if (take.when.onGround === false) return 'air';
  return 'anywhere';
}

/** Why the library lists nothing: the "Fits now" filter needs a flight before anything fits. */
export type EmptyReason = 'no-sim' | 'no-flight' | 'nothing-fits' | 'no-takes';

export function emptyReason(status: Status | null, onlyPlayable: boolean): EmptyReason {
  if (!onlyPlayable) return 'no-takes';
  if (!status?.sim.connected) return 'no-sim';
  if (!status.aircraft) return 'no-flight';
  return 'nothing-fits';
}

/** Whether a take can play now, and if not, a short reason for the player. */
export function availability(take: Take, status: Status | null): Availability {
  if (!status) return { playable: false, reason: 'Waiting for the Shot Director module.' };
  if (!status.sim.connected) return { playable: false, reason: 'Waiting for the simulator.' };
  if (!status.aircraft) return { playable: false, reason: 'Load a flight first.' };
  const reason = takeMismatch(take, status.aircraft);
  return reason === null ? { playable: true } : { playable: false, reason };
}

/**
 * The entries for the aircraft flown now: takes bound to other aircraft types are not listed at
 * all (nor before the aircraft is known).
 */
export function entriesForAircraft(
  entries: readonly LibraryEntry[],
  status: Status | null,
): LibraryEntry[] {
  const model = status?.aircraft?.model;
  return entries.filter((e) => takeForAircraft(e.take, model));
}

/** Entries for this aircraft grouped in display order, optionally only those that can play now. */
export function groupEntries(
  entries: readonly LibraryEntry[],
  status: Status | null,
  onlyPlayable: boolean,
): { readonly group: Group; readonly entries: readonly LibraryEntry[] }[] {
  const listed = entriesForAircraft(entries, status);
  return GROUP_ORDER.map((group) => ({
    group,
    entries: listed.filter(
      (e) => groupOf(e.take) === group && (!onlyPlayable || availability(e.take, status).playable),
    ),
  })).filter((g) => g.entries.length > 0);
}

/**
 * What the panel says after an import. Takes for other aircraft are added but not listed, so it
 * says where they went.
 */
export function importMessage(takes: readonly Take[], model: string | undefined): string {
  const added =
    takes.length === 1
      ? `Added “${takes[0]?.title ?? ''}”.`
      : `Added ${String(takes.length)} takes.`;
  const hidden = takes.filter((t) => !takeForAircraft(t, model)).length;
  if (hidden === 0) return added;
  if (hidden === takes.length) {
    return `${added} ${takes.length === 1 ? 'It is' : 'They are'} for other aircraft: shown when you fly one.`;
  }
  return `${added} ${String(hidden)} of them ${hidden === 1 ? 'is' : 'are'} for other aircraft: shown when you fly one.`;
}

/** Adds imported takes; a take imported again replaces the earlier copy. */
export function mergeImported(
  entries: readonly LibraryEntry[],
  takes: readonly Take[],
): LibraryEntry[] {
  const added = takes.map((t) => entry('imported', t));
  const keys = new Set(added.map((e) => e.key));
  return [...entries.filter((e) => !keys.has(e.key)), ...added];
}

/** Adds a take or, when one with the same key is there, replaces it where it stands. */
export function upsertEntry(entries: readonly LibraryEntry[], added: LibraryEntry): LibraryEntry[] {
  const at = entries.findIndex((e) => e.key === added.key);
  if (at < 0) return [...entries, added];
  return entries.map((e, i) => (i === at ? added : e));
}

/** Takes the player can remove: theirs and the imported ones, never the presets. */
export const removable = (e: LibraryEntry): boolean => e.source !== 'preset';

/** Takes the player can share: the same ones (every player already has the presets). */
export const shareable = removable;

/** 0:24, 1:05, 12:00. */
export function formatSeconds(sec: number): string {
  const whole = Math.max(0, Math.round(sec));
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return `${String(minutes)}:${String(seconds).padStart(2, '0')}`;
}

export const takeLength = (take: Take, holdSec: number): string =>
  formatSeconds(takeDurationSec(take, holdSec));

/** "×0.31" when the take adapts to the aircraft flown now, `null` when it plays as made. */
export function fitLabel(take: Take, status: Status | null): string | null {
  const aircraft = status?.aircraft;
  if (!aircraft || aircraft.wingspanM <= 0) return null;
  const { lengthM, noseM } = aircraft;
  const s = fitTo(take.fit, {
    wingspanM: aircraft.wingspanM,
    ...(lengthM !== undefined && lengthM > 0 ? { lengthM } : {}),
    ...(noseM !== undefined ? { noseM } : {}),
  }).x;
  return Math.abs(s - 1) < 0.05 ? null : `×${s.toFixed(2)}`;
}

/** What the panel says when a take ends; `null` when nothing needs saying. */
export function endMessage(reason: EndReason, message?: string): string | null {
  switch (reason) {
    case 'finished':
    case 'stopped':
    case 'replaced':
      return null;
    case 'viewPicked':
      return 'Stopped: you picked another view.';
    case 'notShown':
      return 'The simulator did not show the camera. Close any menu or the replay, then try again.';
    case 'error':
      return message ?? 'Something went wrong in the Shot Director module.';
    case 'outOfRing':
      return 'Ended early: the aircraft went past the LOD ring. You can set the ring in Shape.';
    case 'tooClose':
      return 'Ended early: the aircraft came up to the camera, which would have gone inside it.';
    case 'outOfRange':
      return 'Ended early: the aircraft was too far from the camera.';
  }
}
