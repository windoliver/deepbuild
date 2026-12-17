import { beforeAll, expect, it } from 'vitest';
import { INHERITED, LOOK_RED, RED, STRONGER, type V3 } from './fixtures.ts';
import { baseColor, meshMaterials, near, nodeAt } from './gltf.ts';
import { AC, TIMEOUT, must, openWorld, plantFails, sceneDone, show, type Imported, type Line, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

function bindsAs(got: Imported, prim: string, color: V3, row: Line): void {
  const node = must(nodeAt(got.glb, prim), `the node of ${prim}`);
  const colors = meshMaterials(got.glb, node).map((m) => baseColor(m).slice(0, 3));
  console.log(`${prim}: base colors ${show(colors)}, want ${show(color)}`);
  expect(colors.length, `${prim} holds a mesh`).toBeGreaterThan(0);
  for (const c of colors) expect(near(c, color, 1e-6), `${prim}'s base color ${show(c)} is the bound material's ${show(color)}`).toBe(true);
  const rows = (Array.isArray(got.report['bindings']) ? got.report['bindings'] : []) as Line[];
  const mine = rows.filter((r) => r['prim'] === prim).map((r) => ({ prim: r['prim'], material: r['material'], from: r['from'], strength: r['strength'] }));
  expect(mine, `the report's bindings row for ${prim}: ${show(rows)}`).toEqual([row]);
}

it(`${AC[4]} binding-inherited.usda: /World/Table binds Red and its mesh Top binds nothing, so Top imports red and the report's bindings row for /World/Table/Top names Red from /World/Table`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  bindsAs(await sceneDone(world, 'binding-inherited.usda'), INHERITED.prim, RED, { prim: INHERITED.prim, material: LOOK_RED, from: INHERITED.from, strength: 'weakerThanDescendants' });
}, TIMEOUT);

it(`${AC[4]} binding-stronger.usda: /World/Shelf binds Red strongerThanDescendants over its mesh Board's own Blue, so Board imports red and the report's bindings row for /World/Shelf/Board names Red from /World/Shelf`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  bindsAs(await sceneDone(world, 'binding-stronger.usda'), STRONGER.prim, RED, { prim: STRONGER.prim, material: LOOK_RED, from: STRONGER.from, strength: 'strongerThanDescendants' });
}, TIMEOUT);

it(`${AC[4]} planted nearest-binding: the importer taking Board's own Blue over the stronger Red fails the output check import.scene, naming Board, Red and Blue`, async () => {
  const planted = must(await openWorld('nearest-binding'), 'a hub planted nearest-binding');
  await plantFails(planted, 'binding-stronger.usda', {}, ['Board', 'Red', 'Blue']);
}, TIMEOUT);
