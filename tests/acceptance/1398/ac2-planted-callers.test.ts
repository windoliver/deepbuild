import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ID, TIMEOUT, WITHHELD_FEATURE, absentFailures, docId, exportCall, exportedOf, filmDoc, none, present, presentedOf, proof, requireGpu, runShow, scenarioOf, sceneDoc, show,
  shownOf, useBins, useFolders, type ShowPlanted,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const [SCENE, FILM] = [docId(1), docId(2)];
const FRAMES = 12;

function listedUnder(planted: ShowPlanted): string[] {
  const dir = folder();
  const what = `planted ${planted}, with ${WITHHELD_FEATURE} withheld`;
  const [scene, held, film] = runShow(bin('deep-show'), scenarioOf(join(dir, 'evidence'), [SCENE, FILM], [
    show(SCENE, sceneDoc({ shadow: true })), present(FILM, filmDoc(FRAMES, { shadow: true })), exportCall(FILM, join(dir, 'film')),
  ], { planted }), { withhold: [WITHHELD_FEATURE] });
  presentedOf(held!, `${what}: the film`);
  const shown = shownOf(scene!, `${what}: the render-back`);
  const exported = exportedOf(film!, `${what}: the export`);
  expect(exported.frames, `${what}: the export holds the film's ${FRAMES} frames`).toBe(FRAMES);
  proof(what, { reply: shown.reply['degradations'] ?? null, receipt: exported.receipt['degradations'] ?? null });
  return [...absentFailures(shown.list, `${what}: the render-back reply`), ...absentFailures(exported.list, `${what}: the export receipt`)];
}

describe(`${ID[2]} the absent feature is derived at the finish, so no caller can leave it out`, () => {
  it(`${ID[2]} a planted caller that never records the fallback still lists feature_absent with pancaked_near_plane, in the reply and in the receipt`, () => {
    requireGpu('a 3D render-back');
    none(listedUnder('fallback_never_recorded'), ID[2]);
  }, TIMEOUT);

  it(`${ID[2]} a planted caller that clears the list before the finish still lists it, in the reply and in the receipt`, () => {
    requireGpu('a 3D render-back');
    none(listedUnder('fallback_list_cleared_before_finish'), ID[2]);
  }, TIMEOUT);
});
