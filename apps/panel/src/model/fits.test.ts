import { type FitProfile } from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import { fitBatches, fitImportMessage, keptKey, keptName, keptSize, shareableFit } from './fits.ts';

const a32nx: FitProfile = {
  model: 'A20N',
  title: 'FlyByWire A320neo',
  eyepoint: [0, 1.33, 15.83],
  lengthM: 38,
  noseM: 13.6,
};

describe('kept measurements', () => {
  it('read as their aircraft and size', () => {
    expect(keptName(a32nx)).toBe('A20N');
    expect(keptName({ ...a32nx, model: undefined })).toBe('FlyByWire A320neo');
    expect(keptSize(a32nx)).toBe('38.0 m long, nose 13.6 m ahead');
    expect(keptKey(a32nx)).toBe('model:A20N@0.00,1.33,15.83');
  });

  it('share as a file, unless the simulator gave a name too long for one', () => {
    const shared = shareableFit(a32nx);
    expect(shared.ok && shared.file.aircraft).toEqual([a32nx]);
    expect(shareableFit({ ...a32nx, model: 'X'.repeat(40) }).ok).toBe(false);
  });
});

describe('fitImportMessage', () => {
  it('says whether takes now fit the aircraft flown', () => {
    expect(fitImportMessage([a32nx], true, 'model:A20N')).toBe(
      'Kept the measurement of the A20N. Takes now fit this aircraft as measured.',
    );
    expect(fitImportMessage([a32nx], false, 'model:A20N')).toMatch(
      /^Kept the measurement of the A20N, but it was made on another version of this aircraft/,
    );
    expect(fitImportMessage([a32nx, { ...a32nx, model: 'C172' }], false, 'model:B738')).toBe(
      'Kept 2 aircraft measurements, for when you fly one of them.',
    );
  });
});

describe('fitBatches', () => {
  it('splits shared measurements into commands the module takes', () => {
    const many = Array.from({ length: 450 }, (_, i) => ({ ...a32nx, title: `A${String(i)}` }));
    expect(fitBatches(many).map((b) => b.length)).toEqual([200, 200, 50]);
    expect(fitBatches(many).flat()).toEqual(many);
    expect(fitBatches([])).toEqual([]);
  });
});
