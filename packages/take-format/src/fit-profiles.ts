import { aircraftModel } from './evaluator.ts';
import { FIT_FORMAT, FIT_FORMAT_VERSION, LIMITS, type FitFile, type FitProfile } from './schema.ts';

/**
 * The aircraft a fit profile is for, as a key: `model:` and its type, or `title:` and its title when
 * it gives no type. Shot Director's module keys measurements the same way (`core/fit_profiles`).
 */
export function fitProfileKey(profile: Pick<FitProfile, 'model' | 'title'>): string {
  const model = aircraftModel(profile.model ?? '');
  return model !== '' ? `model:${model}` : `title:${(profile.title ?? '').trim()}`;
}

/** How a profile's aircraft reads: its type, or its title. */
export const fitProfileName = (profile: Pick<FitProfile, 'model' | 'title'>): string => {
  const key = fitProfileKey(profile);
  return key.slice(key.indexOf(':') + 1);
};

/** A fit profiles file holding these profiles (1–200), titled after the aircraft. */
export function fitFile(profiles: readonly FitProfile[]): FitFile {
  const first = profiles[0];
  const title =
    profiles.length === 1 && first
      ? `${fitProfileName(first)} measurement`
      : `${String(profiles.length)} aircraft measurements`;
  return {
    format: FIT_FORMAT,
    version: FIT_FORMAT_VERSION,
    title: title.slice(0, LIMITS.titleLength),
    aircraft: profiles.slice(0, LIMITS.profilesPerFile),
  };
}
