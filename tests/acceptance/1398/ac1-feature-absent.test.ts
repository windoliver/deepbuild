import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ID, TIMEOUT, WITHHELD_FEATURE, absentFailures, docId, exportCall, exportedOf, filesUnder, filmDoc, grantedFailures, none, present, presentedOf, proof, requireGpu, runShow,
  scenarioOf, sceneDoc, show, shownOf, useBins, useFolders, type Exported, type JsonValue, type ShowStartup, type Shown,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const [SCENE, FILM] = [docId(1), docId(2)];
const FRAMES = 12;

function rendered(startup: ShowStartup, what: string): { shown: Shown; exported: Exported } {
  const dir = folder();
  const out = join(dir, 'film');
  const [scene, held, film] = runShow(bin('deep-show'), scenarioOf(join(dir, 'evidence'), [SCENE, FILM], [
    show(SCENE, sceneDoc({ shadow: true })), present(FILM, filmDoc(FRAMES, { shadow: true })), exportCall(FILM, out),
  ]), startup);
  presentedOf(held!, `${what}: the film`);
  const shown = shownOf(scene!, `${what}: the render-back of the crate in the sun`);
  const exported = exportedOf(film!, `${what}: the export of the crate circled in the sun`);
  expect(exported.frames, `${what}: the export holds the film's ${FRAMES} frames`).toBe(FRAMES);
  expect(new Set(exported.hashes).size, `${what}: the camera moves every frame, so each of the ${FRAMES} frames is its own picture`).toBe(FRAMES);
  expect(filesUnder(out).length, `${what}: the export wrote its ${FRAMES} frames`).toBe(FRAMES);
  proof(`${what}: the render-back reply`, { degradations: shown.reply['degradations'] ?? null, pipelines: shown.reply['pipelines'] ?? null });
  proof(`${what}: the export receipt`, { degradations: exported.receipt['degradations'] ?? null, pipelines: exported.receipt['pipelines'] ?? null, adapter: exported.receipt['adapter'] as JsonValue });
  return { shown, exported };
}

describe(`${ID[1]} a frame drawn without depth-clip control says so in its render-back reply and in its export receipt`, () => {
  it(`${ID[1]} with depth-clip control withheld, the render-back reply and the export receipt both list feature_absent with pancaked_near_plane`, () => {
    requireGpu('a 3D render-back');
    const { shown, exported } = rendered({ withhold: [WITHHELD_FEATURE] }, `with ${WITHHELD_FEATURE} withheld`);
    none([...absentFailures(shown.list, 'the render-back reply'), ...absentFailures(exported.list, 'the export receipt')], ID[1]);
  }, TIMEOUT);

  it(`${ID[1]} with depth-clip control granted, neither lists it, and each still carries its list`, () => {
    requireGpu('a 3D render-back');
    const { shown, exported } = rendered({}, `with ${WITHHELD_FEATURE} granted`);
    none([...grantedFailures(shown.list, 'the render-back reply'), ...grantedFailures(exported.list, 'the export receipt')], ID[1]);
  }, TIMEOUT);
});
