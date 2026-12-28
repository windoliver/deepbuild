import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC7, BASE_ROLE, OPTIONS, TIMEOUT, arr, caseColor, caseDocument, evidencePicture, exportFilm, exportedFrames, fl, hex,
  none, obj, pick, present, read, runScenario, sameColor, scenario, show, str, swatchColor, tempDir, useDeepShow, view,
} from './helpers.ts';

const deepShow = useDeepShow();

describe(`${AC7} the color variant set`, () => {
  it(`${AC7} a view-class choice recolors the case on each pick while read gives the saved document's hash unchanged`, () => {
    const evidence = tempDir();
    try {
      const calls = [present(0, caseDocument('view')), read(fl(0.5)), view(fl(0.5))];
      OPTIONS.forEach((o, i) => calls.push(pick(fl(1 + i), o.name), view(fl(1.25 + i)), read(fl(1.5 + i))));
      const replies = runScenario(deepShow(), scenario(evidence, calls), 'the view-class choice');
      expect(replies[0]!['outcome'], `deep show presents the case: ${show(replies[0])}`).toBe('presented');
      const saved = str(replies[1]!['hash'], 'read before any pick: hash');
      let before = caseColor(evidencePicture(evidence, replies[2]!, 'the view before any pick'));
      const failures: string[] = [];
      OPTIONS.forEach((o, i) => {
        const [input, shown, after] = [replies[3 + 3 * i]!, replies[4 + 3 * i]!, replies[5 + 3 * i]!];
        if (input['code'] !== undefined) failures.push(`pick ${o.name} is refused: ${show(input)}`);
        const img = evidencePicture(evidence, shown, `the view after picking ${o.name}`);
        const got = caseColor(img);
        const want = swatchColor(img, o.role);
        if (!sameColor(got, want)) failures.push(`after picking ${o.name} the case is ${hex(got)}, not ${hex(want)}, the ${o.role} swatch`);
        if (sameColor(got, before)) failures.push(`picking ${o.name} leaves the case ${hex(got)}, as before the pick`);
        before = got;
        const hash = str(after['hash'], `read after picking ${o.name}: hash`);
        if (hash !== saved) failures.push(`after picking ${o.name} read gives hash ${hash}, not the saved ${saved}`);
      });
      none(failures, 'each view-class pick recolors the case and leaves the saved hash');
    } finally {
      rmSync(evidence, { recursive: true, force: true });
    }
  }, TIMEOUT);

  it(`${AC7} a document-class choice with entries at 2, 4 and 6 s exports a film showing each color in turn from those times`, () => {
    const evidence = tempDir();
    try {
      const out = join(evidence, 'film');
      const calls = [present(0, caseDocument('document')), ...OPTIONS.map((o, i) => pick(fl(2 + 2 * i), o.name)), exportFilm(fl(7), out)];
      const replies = runScenario(deepShow(), scenario(evidence, calls), 'the document-class choice');
      expect(replies[0]!['outcome'], `deep show presents the case: ${show(replies[0])}`).toBe('presented');
      const entries = OPTIONS.map((o, i) => arr(replies[1 + i]!['appended'], `pick ${o.name}: appended`).map((e) => {
        const entry = obj(e, `pick ${o.name}: appended entry`);
        return [entry['t'], entry['value']];
      }));
      expect(entries, 'each pick appends one entry at its time').toEqual(OPTIONS.map((o, i) => [[fl(2 + 2 * i), o.name]]));
      expect(replies[4]!['outcome'], `the film is exported: ${show(replies[4])}`).toBe('exported');
      const frames = exportedFrames(out, 'the film');
      expect(frames.length, 'the 8 s film at 8 fps has 64 frames').toBe(64);
      const roleAt = (k: number): string => (k < 16 ? BASE_ROLE : OPTIONS[Math.floor((k - 16) / 16)]!.role);
      const failures: string[] = [];
      frames.forEach((img, k) => {
        const got = caseColor(img);
        const want = swatchColor(img, roleAt(k));
        if (!sameColor(got, want)) failures.push(`frame ${k} (${k / 8} s): the case is ${hex(got)}, not ${hex(want)}, the ${roleAt(k)} swatch`);
        if ([16, 32, 48].includes(k) && sameColor(got, caseColor(frames[k - 1]!))) failures.push(`frame ${k} (${k / 8} s): the case keeps ${hex(got)} from the frame before its entry`);
      });
      none(failures, 'the film shows each color from its entry');
    } finally {
      rmSync(evidence, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
