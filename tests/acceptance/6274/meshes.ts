import { carParts } from '../1616/car.ts';
import { bracket, denseCrate, door, lowFillCrate, sealedBoxCrate, threeMaterialCrate } from '../936-redraft-b/fixtures.ts';
import type { Json, V3 } from '../936-redraft-b/gltf.ts';
import { Jobs, type Planned } from '../6273/chain.ts';
import { glbOf } from '../6273/shapes.ts';
import { runTool, type Entry } from '../6273/tool.ts';
import { fineSphere, softBox, wavedSheet, welded, wheel, type Triangle } from './shapes.ts';

export const DENSITY = 200;
export const asked = (resolution: number): Json => ({ uv: 'uv1', texel_density: DENSITY, padding: 4, resolution, rotate_charts: true, by_material: false });
export const ROUNDED = {
  'fine sphere': { shape: fineSphere, resolution: 1024 },
  'box with soft edges': { shape: softBox, resolution: 512 },
  wheel: { shape: wheel, resolution: 512 },
  'waved sheet': { shape: wavedSheet, resolution: 512 },
} as const;
export type Rounded = keyof typeof ROUNDED;
export const roundedGlb = (name: Rounded): Buffer => glbOf(ROUNDED[name].shape(), name.replaceAll(' ', '-'));

export const DENSE = { divided: 104_256, reduced: 28_500, resolution: 2048 } as const;
const middle = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const intoFour = ([a, b, c]: Triangle): Triangle[] => {
  const [d, e, f] = [middle(a, b), middle(b, c), middle(c, a)];
  return [[a, d, f], [d, b, e], [f, e, c], [d, e, f]];
};
export function denseHatchback(baseSimplify: Entry): { divided: number; mesh: Buffer } {
  const placed = carParts().flatMap(({ at, triangles }) => triangles.map((t) => t.map((p) => p.map((x, k) => x + at[k]!)) as Triangle));
  const divided = placed.flatMap(intoFour).flatMap(intoFour);
  const levels = [{ ratio: DENSE.reduced / divided.length }];
  const { outputs } = runTool(baseSimplify, { levels, auto: { growth: 2, min_gain: 0.25, max_error: 0.05 }, error: 1, lock_border: true, keep: [], weld: false }, { mesh: glbOf(welded(divided), 'hatchback') });
  return { divided: divided.length, mesh: outputs.lods! };
}

const prop = (prompt: string, height: number, budget: string, more: Json = {}): Json => ({ class: 'prop', prompt, height, budget, ...more });
export const PROPS = {
  crate: { mesh: () => denseCrate().mesh, recipe: prop('a wooden shipping crate with plank sides', 1.04, 'small_prop') },
  'three-material crate': { mesh: () => threeMaterialCrate().mesh, recipe: prop('a wooden shipping crate', 1.04, 'small_prop') },
  'low-fill crate': { mesh: () => lowFillCrate().mesh, recipe: prop('a wooden shipping crate', 0.83, 'small_prop') },
  'sealed-box crate': { mesh: () => sealedBoxCrate().mesh, recipe: prop('a wooden shipping crate', 0.83, 'small_prop') },
  door: { mesh: () => door('hinge').mesh, recipe: prop('a wooden door', 2, 'small_prop', { pivot: 'hinge' }) },
  bracket: { mesh: () => bracket().mesh, recipe: prop('a steel bracket', 0.1, 'kit_part') },
} as const;
export type Prop = keyof typeof PROPS;

export async function unwrapStep(jobs: Jobs, name: Prop, base: { recipe: Entry; remesh: Entry }): Promise<{ params: Json; mesh: Buffer }> {
  const { mesh, recipe } = PROPS[name];
  const planned = jobs.plan(recipe, mesh(), jobs.recipeTool(recipe.class), base.recipe);
  const find = (list: Planned[]): Planned[] => list.flatMap((p) => (p.job ? [...(p.job.kind === 'unwrap' ? [p] : []), ...find(p.job.inputs)] : []));
  const [step] = find(planned);
  if (!step?.job) throw Error(`the base's asset.game plans no unwrap for the ${name}`);
  return { params: JSON.parse(step.job.params) as Json, mesh: (await jobs.made(step.job.inputs[0]!, { remesh: base.remesh })).bytes };
}
