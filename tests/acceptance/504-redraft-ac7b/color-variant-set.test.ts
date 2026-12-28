import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  COLORS, CRITERION, FLICKS, Script, TIMEOUT, UNPICKED_ROLE, arr, caseDoc, caseMismatch, exportFilm, exportedFrames, lookRoleColor, none, obj, pick,
  present, presented, revisionHashes, revisions, runShow, show, useDeepShow, useFolder, view, viewPicture,
} from './helpers.ts';

const deepShow = useDeepShow();
const folder = useFolder();
const ENTRY_SECONDS = [2, 4, 6] as const;
const FRAMES_PER_SECOND = 10;
const FILM_SECONDS = 8;

it(`${CRITERION} a view-class choice bound to a three-option color variant set recolors the case on each pick while the saved document's hash stays the same`, () => {
  const evidence = folder();
  const s = new Script();
  const shown = s.at(1, present(caseDoc('view')));
  const before = s.at(1.05, revisions());
  const unpicked = s.at(1.1, view());
  const picks = COLORS.map((color, k) => ({ color, input: s.at(2 + k, pick(color.name)), view: s.at(2.1 + k, view()), revisions: s.at(2.2 + k, revisions()) }));
  const r = runShow(deepShow(), evidence, s.calls, 'the view-class choice');
  presented(r[shown], 'the case with a view-class color choice');
  const saved = revisionHashes(r[before], 'the revisions before any pick');
  expect(saved.length, 'the saved document has a revision before any pick').toBeGreaterThan(0);
  expect(caseMismatch(viewPicture(evidence, r[unpicked], 'the view before any pick'), lookRoleColor(UNPICKED_ROLE), 'the view before any pick'), `before any pick the case shows its own ${UNPICKED_ROLE} color`).toBeNull();
  const failures: string[] = [];
  for (const p of picks) {
    expect(obj(r[p.input], `the pick of ${p.color.name}`)['code'], `the pick of ${p.color.name} is taken: ${show(r[p.input])}`).toBeUndefined();
    const recolored = caseMismatch(viewPicture(evidence, r[p.view], `the view after picking ${p.color.name}`), lookRoleColor(p.color.role), `the view after picking ${p.color.name}`);
    if (recolored) failures.push(recolored);
    const after = revisionHashes(r[p.revisions], `the revisions after picking ${p.color.name}`);
    if (show(after) !== show(saved)) failures.push(`after picking ${p.color.name} the saved document's revisions hash ${show(after)}, not ${show(saved)} as before any pick`);
  }
  none(failures, 'each view-class pick recolors the case and leaves the saved document as it was');
}, TIMEOUT);

it(`${CRITERION} a document-class choice with entries at 2, 4 and 6 s exports a film that shows each color in turn from those times`, () => {
  const evidence = folder();
  const out = join(folder(), 'film');
  const s = new Script();
  const shown = s.at(0.5, present(caseDoc('document')));
  const entries = COLORS.map((color, k) => s.at(ENTRY_SECONDS[k]!, pick(color.name)));
  const film = s.at(7, exportFilm(out));
  const r = runShow(deepShow(), evidence, s.calls, 'the document-class choice');
  presented(r[shown], 'the case with a document-class color choice');
  COLORS.forEach((color, k) => {
    const appended = arr(obj(r[entries[k]!], `the pick of ${color.name}`)['appended'], `the pick of ${color.name}: appended (${show(r[entries[k]!])})`);
    expect(appended.map((e) => [obj(e, 'an entry')['t'], obj(e, 'an entry')['control'], obj(e, 'an entry')['value']]), `the pick of ${color.name} appends one entry at ${ENTRY_SECONDS[k]} s`)
      .toEqual([[ENTRY_SECONDS[k]! * FLICKS, 'color', color.name]]);
  });
  const frames = exportedFrames(r[film], out, 'the png_seq export of the film');
  expect(frames.length, `the ${FILM_SECONDS} s film at ${FRAMES_PER_SECOND} frames a second`).toBe(FILM_SECONDS * FRAMES_PER_SECOND);
  const failures: string[] = [];
  frames.forEach((frame, n) => {
    const picked = ENTRY_SECONDS.filter((t) => t * FRAMES_PER_SECOND <= n).length - 1;
    const role = picked < 0 ? UNPICKED_ROLE : COLORS[picked]!.role;
    const name = picked < 0 ? 'unpicked' : COLORS[picked]!.name;
    const mismatch = caseMismatch(frame, lookRoleColor(role), `frame ${n} at ${(n / FRAMES_PER_SECOND).toFixed(1)} s, which shows ${name}`);
    if (mismatch) failures.push(mismatch);
  });
  none(failures, 'the exported film shows each color in turn from its entry\'s time');
}, TIMEOUT);
