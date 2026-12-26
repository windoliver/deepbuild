import { expect, test } from 'vitest';
import { TIMEOUT, useGpu } from '../178/helpers.ts';
import { insideOutline, missedReference } from '../422-redraft-ac5/match.ts';
import {
  AC, ASSET, DARK_SKY, PLAIN_LOOK, camera, failsNaming, frameAt, framesOf, importOf, inside, khronos, lobeFieldProblems, none, orthoCamera, px, readIds, readLinear, readPng, runGpu,
  sceneAsset, sessionDoc, sun, useDir, view3dCall, writeJson, type Fetched, type JsonObject,
} from '../428/helpers.ts';
import { max3, type V3 } from '../428/reference.ts';
import { judgedPixels, load, type Judged } from './samples.ts';
import { LUX, ROUGH_ONE_COLUMN, SPHERES_SUN, VIEWS, lightOf, type SampleView } from './views.ts';

const bin = useGpu();
const dir = useDir();
const named = (view: SampleView, material: number): string => `${view.sample} material ${material} (${view.shows})`;
const expectedOf = (view: SampleView, file: Fetched): Judged[] => judgedPixels(load(file.gltf, view.materials), view.camera, lightOf(view), view.materials, view.every);

async function sampleFiles(): Promise<Fetched[]> {
  const files = new Map<string, Fetched>();
  for (const { sample } of VIEWS) if (!files.has(sample)) files.set(sample, await khronos(sample, dir()));
  return VIEWS.map((view) => files.get(view.sample)!);
}

function askFor(name: string, file: Fetched, cam: JsonObject, size: [number, number], sunAt: V3 | null): JsonObject {
  const items = { cam, sky: DARK_SKY, [ASSET]: sceneAsset(file.sha), ...(sunAt ? { sun: sun(LUX, sunAt) } : {}) };
  const doc = writeJson(dir(), name, sessionDoc(`khronos-${name}`, size, items));
  return view3dCall({ doc, look: PLAIN_LOOK, size, targets: ['final', 'linear', 'ids'], imports: true, assets: file.assets, uris: file.uris, licenses: file.licenses });
}

function missedMaterials(view: SampleView, file: Fetched, reply: JsonObject): string[] {
  const what = `${view.sample}, ${view.shows}`; const frame = frameAt(framesOf(reply, what), 0, what);
  const drawn = readLinear(dir(), frame.linear, view.camera.size, `${what}: the linear target`);
  const ids = readIds(dir(), frame, `${what}: the object IDs`);
  const expected = expectedOf(view, file); const judged = insideOutline(expected, ids.at, (id) => id.startsWith(`${ASSET}#`));
  return view.materials.flatMap((material) => {
    const mine = judged.filter((p) => p.material === material);
    expect(mine.length, `${named(view, material)} is drawn where the reference has its pixels`).toBeGreaterThan(0.9 * expected.filter((p) => p.material === material).length);
    return missedReference(named(view, material), mine, drawn.at);
  });
}

test(`${AC[1]}: SheenChair, AnisotropyStrengthTest and DiffuseTransmissionTest import with their sheen, anisotropy and diffuse transmission and match the CPU reference of the same lobes within 1%`, async () => {
  const files = await sampleFiles();
  const replies = runGpu(bin(), dir(), VIEWS.map((view, i) => askFor(`view-${i}`, files[i]!, camera(view.camera.position, view.camera.target, view.camera.fov), view.camera.size, view.sun)));
  none(VIEWS.flatMap((view, i) => [
    ...lobeFieldProblems(files[i]!.gltf, importOf(replies[i]!, ASSET, view.sample), view.sample),
    ...missedMaterials(view, files[i]!, replies[i]!),
  ]), 'every sample imports its lobes and matches the reference within 1%');
}, TIMEOUT);

test(`${AC[1]}: in AnisotropyStrengthTest every stretched sphere of the roughness 1 column equals the strength 0 sphere below it within 1 code value`, async () => {
  const file = await khronos('AnisotropyStrengthTest', dir());
  const [reply] = runGpu(bin(), dir(), [askFor('column', file, orthoCamera(ROUGH_ONE_COLUMN), ROUGH_ONE_COLUMN.size, SPHERES_SUN)]);
  const frame = frameAt(framesOf(reply!, 'the column'), 0, 'the column');
  const final = readPng(dir(), frame.final, 'the column: the final target'); const ids = readIds(dir(), frame, 'the column: the object IDs');
  const round = inside(ids, ids.at(80, 1040)!, 2).filter(([x, y]) => max3(px(final, x, y)) > 0);
  expect(round.length, 'the strength 0 sphere is drawn and lit').toBeGreaterThan(10_000);
  none([1, 2, 3, 4, 5, 6].flatMap((sixths) => {
    const apart = max3([0, 1, 2].map((c) => Math.max(...round.map(([x, y]) => Math.abs(px(final, x, y)[c]! - px(final, x, y - 160 * sixths)[c]!)))));
    return apart > 1 ? [`AnisotropyStrengthTest material ${42 + sixths} (roughness 1, strength ${sixths}/6): up to ${apart} code values from the strength 0 sphere`] : [];
  }), 'the roughness 1 column against its strength 0 sphere');
}, TIMEOUT);

test(`${AC[1]}: at the pixels judged, a picture without the sheen, the stretched highlight or the light let through misses the reference of every material`, async () => {
  const files = await sampleFiles();
  const missed = VIEWS.flatMap((view, i) => {
    const pixels = expectedOf(view, files[i]!);
    const without = new Map(pixels.map((p) => [`${p.x},${p.y}`, p.without]));
    return view.materials.flatMap((material) => missedReference(named(view, material), pixels.filter((p) => p.material === material), (x, y) => without.get(`${x},${y}`)!));
  });
  failsNaming(missed, VIEWS.flatMap((view) => view.materials.map((material) => named(view, material))), 'a picture without the lobes');
}, TIMEOUT);
