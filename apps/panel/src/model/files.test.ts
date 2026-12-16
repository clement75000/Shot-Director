import {
  FORMAT_VERSION,
  PACK_FORMAT,
  fitFile,
  PRESET_BY_ID,
  serializeDocument,
  type Take,
} from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import { exportFileName, inboxMessage, readInbox } from './files.ts';

const mine: Take = { ...PRESET_BY_ID.get('gate-orbit')!, id: 'my-orbit', title: 'My orbit' };
const other: Take = { ...PRESET_BY_ID.get('gate-orbit')!, id: 'other', title: 'Other' };

describe('take files', () => {
  it('names a file after the take id', () => {
    expect(exportFileName(mine)).toBe('my-orbit.sdtake');
  });

  it('reads takes and packs, and lists the files it could not read', () => {
    const pack = serializeDocument({
      format: PACK_FORMAT,
      version: FORMAT_VERSION,
      title: 'Two',
      takes: [mine, other],
    });
    const result = readInbox(
      [
        { name: 'a.sdtake', text: `\uFEFF${serializeDocument(mine)}` },
        { name: 'b.sdpack', text: pack },
        { name: 'c.sdtake', text: 'not json' },
      ],
      [{ name: 'd.sdtake', error: 'Too large or unreadable.' }],
    );
    expect(result.takes.map((t) => t.id)).toEqual(['my-orbit', 'my-orbit', 'other']);
    expect(result.files).toBe(2);
    expect(result.problems.map((p) => p.name)).toEqual(['d.sdtake', 'c.sdtake']);
    const message = inboxMessage(result, 'A20N');
    expect(message.ok).toBe(true);
    expect(message.text).toMatch(/^Added 3 takes\. Read 2 files\. Not imported: d\.sdtake: /);
  });

  it('says where the Inbox is when it is empty', () => {
    const message = inboxMessage(readInbox([]), undefined);
    expect(message).toEqual({
      ok: false,
      text: 'The Inbox is empty. Put .sdtake, .sdpack, .sdfit or .sdviews files in the Inbox folder of Shot Director’s work folder.',
    });
  });

  it('says why nothing came in', () => {
    const message = inboxMessage(readInbox([{ name: 'x.sdtake', text: '{}' }]), undefined);
    expect(message.ok).toBe(false);
    expect(message.text).toMatch(/^Nothing imported\. x\.sdtake: /);
  });

  it('reads measurements from .sdfit files, and names their file', () => {
    const fit = fitFile([{ model: 'A20N', eyepoint: [0, 1.33, 15.83], lengthM: 38, noseM: 13.6 }]);
    expect(exportFileName(fit)).toBe('a20n-measurement.sdfit');
    const result = readInbox([{ name: 'a20n.sdfit', text: serializeDocument(fit) }]);
    expect(result.takes).toEqual([]);
    expect(result.profiles).toEqual(fit.aircraft);
    expect(inboxMessage(result, undefined, { ok: true, text: 'Kept it.' })).toEqual({
      ok: true,
      text: 'Kept it.',
    });
    expect(inboxMessage(result, undefined, { ok: false, text: 'Refused.' })).toEqual({
      ok: false,
      text: 'Nothing imported. Refused.',
    });
  });
});
