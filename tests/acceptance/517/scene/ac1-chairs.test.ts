import { beforeAll, expect, it } from 'vitest';
import { CHAIRS, CHAIRS_METERS_PER_UNIT, LACQUER, SEAT_MAX, SEAT_MIN, type V3 } from './fixtures.ts';
import { accessor, apply, near, nodeAt, nodes, validatorErrors, worldMatrix } from './gltf.ts';
import { AC, TIMEOUT, must, openWorld, plantFails, sceneDone, show, word, type Line, type World } from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);

const toMetresYUp = (p: readonly number[]): V3 => [p[0]! * CHAIRS_METERS_PER_UNIT, p[2]! * CHAIRS_METERS_PER_UNIT, -p[1]! * CHAIRS_METERS_PER_UNIT];
const boundsOf = (points: readonly (readonly number[])[]): number[] => [0, 1, 2].map((a) => Math.min(...points.map((p) => p[a]!))).concat([0, 1, 2].map((a) => Math.max(...points.map((p) => p[a]!))));

it(`${AC[1]} chairs.usda, 3 instanced chairs in centimetres with Z up, imports to a .glb the glTF Validator passes, each chair's seat standing at the file's position in metres with +Y up, the 3 seats one mesh`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { bytes, glb } = await sceneDone(world, 'chairs.usda');
  expect(await validatorErrors(bytes), 'the glTF Validator finds no error in the .glb').toEqual([]);
  const meshes: unknown[] = [];
  for (const chair of CHAIRS) {
    const seat = must(nodeAt(glb, `${chair.path}/Seat`), `the node of ${chair.path}/Seat`);
    const mesh = nodes(glb)[seat]!['mesh'];
    meshes.push(mesh);
    const primitives = ((glb.json['meshes'] as Line[] | undefined)?.[Number(mesh)]?.['primitives'] ?? []) as Line[];
    expect(primitives.length, `${chair.path}/Seat holds a mesh: ${show(nodes(glb)[seat])}`).toBeGreaterThan(0);
    const at = worldMatrix(glb, seat);
    const got = boundsOf(primitives.flatMap((p) => accessor(glb, Number(p['attributes']['POSITION']))).map((p) => apply(at, p)));
    const want = boundsOf([SEAT_MIN, SEAT_MAX].map((c) => toMetresYUp(c.map((v, i) => v + chair.at[i]!))));
    console.log(`${AC[1]} ${chair.path}/Seat stands in [${got.map((v) => v.toFixed(6)).join(', ')}] m, want [${want.join(', ')}]`);
    expect(near(got, want, 1e-5), `${chair.path}/Seat's bounds in the scene are [${got.join(', ')}], want [${want.join(', ')}] (min then max, m, +Y up)`).toBe(true);
  }
  expect(new Set(meshes).size, `the 3 seats hold one mesh: ${show(meshes)}`).toBe(1);
}, TIMEOUT);

it(`${AC[1]} chairs.usda's lacquer sets clearcoat, which the glTF material model can't hold, and the report lists it in dropped under the material's path`, async () => {
  const world = must(w, 'a hub with the import kind\'s scene tool');
  const { report } = await sceneDone(world, 'chairs.usda');
  const dropped = (Array.isArray(report['dropped']) ? report['dropped'] : []) as Line[];
  expect(dropped.filter((d) => d['prim'] === LACQUER && d['what'] === 'inputs:clearcoat'), `dropped: ${show(dropped)}`).toHaveLength(1);
}, TIMEOUT);

it(`${AC[1]} planted copies-mesh-per-instance: the importer giving each chair its own copy of the mesh fails the output check import.scene, naming the node count 3`, async () => {
  const planted = must(await openWorld('copies-mesh-per-instance'), 'a hub planted copies-mesh-per-instance');
  const reason = await plantFails(planted, 'chairs.usda', {}, []);
  expect(word(reason, '3'), `the reason names the node count 3: ${reason.slice(0, 900)}`).toBe(true);
}, TIMEOUT);
