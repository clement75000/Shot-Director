import {
  LIMITS,
  fitFile,
  fitFileSchema,
  fitProfileKey,
  fitProfileName,
  type FitFile,
  type FitProfile,
} from '@shot-director/take-format';
import type { KeptProfile } from '../protocol.ts';
import { alongLabel } from './measure.ts';

/**
 * Sharing measurements (docs/ux-flows.md, "Share a measurement"): Measure keeps an aircraft's
 * length and nose in the module; a player shares them as a `.sdfit` file or a share code, so others
 * flying that aircraft skip measuring. The module keeps what is imported, for any aircraft.
 */

/** The aircraft a kept measurement is for, as Settings names it. */
export const keptName = (profile: KeptProfile): string => fitProfileName(profile);

/** What a kept measurement says: `38.0 m long, nose 13.6 m ahead`. */
export const keptSize = (profile: KeptProfile): string =>
  `${profile.lengthM.toFixed(1)} m long, nose ${alongLabel(profile.noseM)}`;

/** A stable key for a kept measurement (its aircraft and eyepoint), for lists. */
export const keptKey = (profile: KeptProfile): string =>
  `${fitProfileKey(profile)}@${profile.eyepoint.map((c) => c.toFixed(2)).join(',')}`;

/**
 * A kept measurement as a file to share, or why it can't be one (a title or type longer than the
 * format allows, which the simulator can give).
 */
export function shareableFit(
  profile: KeptProfile,
): { readonly ok: true; readonly file: FitFile } | { readonly ok: false; readonly error: string } {
  const checked = fitFileSchema.safeParse(fitFile([profile]));
  return checked.success
    ? { ok: true, file: checked.data }
    : { ok: false, error: 'This measurement can’t be shared: the aircraft’s name is too long.' };
}

/**
 * Shared measurements in commands the module takes: at most one file's worth each (its own limit,
 * `kMaxFitProfiles`), so an Inbox of several full files is kept whole.
 */
export function fitBatches(profiles: readonly FitProfile[]): FitProfile[][] {
  const batches: FitProfile[][] = [];
  for (let i = 0; i < profiles.length; i += LIMITS.profilesPerFile) {
    batches.push(profiles.slice(i, i + LIMITS.profilesPerFile));
  }
  return batches;
}

/**
 * What the panel says after keeping shared measurements. `fitsNow`: one is for the aircraft flown
 * now, with its eyepoint. `flownKey`: that aircraft, as `fitProfileKey` keys it.
 */
export function fitImportMessage(
  profiles: readonly FitProfile[],
  fitsNow: boolean,
  flownKey: string | null,
): string {
  const first = profiles[0];
  const what =
    profiles.length === 1 && first
      ? `the measurement of the ${fitProfileName(first)}`
      : `${String(profiles.length)} aircraft measurements`;
  if (fitsNow) return `Kept ${what}. Takes now fit this aircraft as measured.`;
  if (flownKey !== null && profiles.some((p) => fitProfileKey(p) === flownKey)) {
    return `Kept ${what}, but it was made on another version of this aircraft (its eyepoint differs), so takes fit yours as before. Measure it in Settings.`;
  }
  return `Kept ${what}, for when you fly ${profiles.length === 1 ? 'it' : 'one of them'}.`;
}
