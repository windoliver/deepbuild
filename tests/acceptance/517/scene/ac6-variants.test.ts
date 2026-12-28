import { beforeAll, expect, it } from 'vitest';
import { VARIANTS, VARIANT_MESH, VARIANT_PRIM, VARIANT_SET } from './fixtures.ts';
import { baseColor, meshMaterials, near, nodeAt } from './gltf.ts';
import { AC, TIMEOUT, must, openWorld, plantFails, sceneDone, show, type Imported, type Line, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

function usesVariant(got: Imported, used: string): void {
  const want = VARIANTS.find((v) => v.name === used)!.color;
  const colors = meshMaterials(got.glb, must(nodeAt(got.glb, VARIANT_MESH), `the node of ${VARIANT_MESH}`)).map((m) => baseColor(m).slice(0, 3));
  console.log(`${VARIANT_MESH}: base colors ${show(colors)}, want ${used} ${show(want)}; report variants ${show(got.report['variants'])}`);
  expect(colors.length, `${VARIANT_MESH} holds a mesh`).toBeGreaterThan(0);
  for (const c of colors) expect(near(c, want, 1 / 255), `the seat's base color ${show(c)} is ${used}'s ${show(want)} within 1/255`).toBe(true);
  const rows = (Array.isArray(got.report['variants']) ? got.report['variants'] : []) as Line[];
  const left = VARIANTS.map((v) => v.name).filter((n) => n !== used);
  expect(rows.map((r) => ({ prim: r['prim'], set: r['set'], used: r['used'], left: r['left'] })), `the report lists the set ${VARIANT_SET} with ${used} used and ${left.join(' and ')} left`).toEqual([{ prim: VARIANT_PRIM, set: VARIANT_SET, used, left }]);
}

it(`${AC[6]} variants.usda, the set color of red, green and blue with red selected, imports the red chair, and the report lists color with red used and green and blue left`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  usesVariant(await sceneDone(world, 'variants.usda'), 'red');
}, TIMEOUT);

it(`${AC[6]} variants.usda with params variants {color: blue} imports the blue chair, its base color blue's within 1/255, and the report lists color with blue used and red and green left`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  usesVariant(await sceneDone(world, 'variants.usda', { variants: { [VARIANT_SET]: 'blue' } }), 'blue');
}, TIMEOUT);

it(`${AC[6]} planted ignores-variant-param: the importer keeping the file's red over the param's blue fails the output check import.scene, naming the set color`, async () => {
  const planted = must(await openWorld('ignores-variant-param'), 'a hub planted ignores-variant-param');
  await plantFails(planted, 'variants.usda', { variants: { [VARIANT_SET]: 'blue' } }, [VARIANT_SET]);
}, TIMEOUT);
