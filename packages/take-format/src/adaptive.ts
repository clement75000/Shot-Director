import { takeForAircraft } from './evaluator.ts';
import type { Take, TakeWhen } from './schema.ts';
import {
  initialValues,
  shapeTake,
  templateById,
  type ShapeSize,
  type TemplateId,
} from './templates.ts';

/**
 * Presets drawn by hand around an A320 (Walk-around, Engine, Wing view) play as drawn on the A320
 * family. On any other aircraft the panel lists them made for that aircraft instead: from the
 * Shape template of the same move with its starting values, or, for Wing view, the aircraft's own
 * left window view (by role). Their id, title and conditions stay, so they read and play as one
 * take everywhere.
 */
type Adapt = (preset: Take, size: ShapeSize) => Take;

/** A take's conditions without its aircraft types. */
function unbound(when: TakeWhen): TakeWhen {
  const { onGround, minGroundSpeedKt, maxGroundSpeedKt } = when;
  return {
    ...(onGround === undefined ? {} : { onGround }),
    ...(minGroundSpeedKt === undefined ? {} : { minGroundSpeedKt }),
    ...(maxGroundSpeedKt === undefined ? {} : { maxGroundSpeedKt }),
  };
}

const fromTemplate =
  (template: TemplateId): Adapt =>
  (preset, size) => {
    const t = templateById(template);
    const shaped = shapeTake(t, initialValues(t, size), size, {
      id: preset.id,
      title: preset.title,
    });
    return {
      ...shaped,
      ...(preset.description === undefined ? {} : { description: preset.description }),
      ...(preset.tags === undefined ? {} : { tags: preset.tags }),
      author: preset.author ?? 'Shot Director',
      license: preset.license ?? 'CC0-1.0',
      when: unbound(preset.when),
    };
  };

const ADAPTERS: Readonly<Record<string, Adapt>> = {
  'walk-around': fromTemplate('walkAround'),
  engine: fromTemplate('engine'),
  'wing-view': (preset) => {
    const first = preset.shots[0];
    return {
      ...preset,
      when: unbound(preset.when),
      shots: [
        {
          kind: 'view',
          durationSec: first?.durationSec ?? 14,
          // The A32NX's left window over the wing; elsewhere, the flown aircraft's own.
          view: { type: 'fixed', index: 14, role: 'window-left' },
        },
      ],
    };
  },
};

/** Whether a preset is made for the flown aircraft when it isn't the one it was drawn on. */
export const isAdaptive = (take: Take): boolean => take.id in ADAPTERS;

/**
 * The preset as the flown aircraft lists and plays it: as drawn on the aircraft types it is bound
 * to, otherwise made for this aircraft (`size`, its type `model`). Other takes are unchanged.
 */
export function adaptPreset(preset: Take, size: ShapeSize, model: string | undefined): Take {
  const adapt = ADAPTERS[preset.id];
  if (!adapt || takeForAircraft(preset, model)) return preset;
  return adapt(preset, size);
}
