import { beforeAll, expect, it } from 'vitest';
import { ENGINE, fromBase } from '../6273/helpers.ts';
import { unpackGlb } from '../936-redraft-b/gltf.ts';
import { cornersOf } from '../6273/measure.ts';
import { AC, NEW, OLD, Unwraps } from './helpers.ts';
import { facesInNoChart } from './measure.ts';
import { DENSE, asked, denseHatchback } from './meshes.ts';

let unwraps: Unwraps;
let hatchback: { divided: number; mesh: Buffer };
beforeAll(async () => {
  unwraps = await Unwraps.load();
  hatchback = denseHatchback(fromBase(ENGINE, 'simplify', 'run.mjs'));
});

let answered: ReturnType<Unwraps['judged']> | undefined;
const onNew = (): ReturnType<Unwraps['judged']> => (answered ??= unwraps.judged(NEW, asked(DENSE.resolution), hatchback.mesh));

it(`${AC[2]} #1616's hatchback divided to 104,256 triangles and simplified to 28,500 is unwrapped on ${NEW} with each face of area in exactly one chart`, async () => {
  const { uv, receipt } = await onNew();
  expect(facesInNoChart(uv, receipt)).toEqual([]);
});

it(`${AC[2]} that unwrapped mesh passes unwrap.charts, so the job keeps it`, async () => {
  expect((await onNew()).findings).toEqual([]);
});

it(`${AC[2]} the same mesh on the base's ${OLD} is refused, naming a face left out of every chart`, () => {
  const glb = unpackGlb(hatchback.mesh);
  const triangles = cornersOf(glb, glb.json.meshes[0].primitives[0]).length;
  expect({ divided: hatchback.divided, near: Math.abs(triangles / DENSE.reduced - 1) <= 0.01 }, `${triangles} triangles`).toEqual({ divided: DENSE.divided, near: true });
  expect(unwraps.answer(OLD, asked(DENSE.resolution), hatchback.mesh).refused).toMatch(/xatlas left face \d+ of item \S+ out of every chart/);
});
