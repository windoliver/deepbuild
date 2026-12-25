import { describe, expect, it } from 'vitest';
import { ARM, GROUND, HALF_ROAD, KERB, ROAD, SKIN, fourWay, plate } from './fixtures.ts';
import { AC, MM, Surface, TIMEOUT, arr, brief, docId, meshOf, noFaults, obj, presented, rowOf, rows, run, scenarioOf, scene, show, told, useFolders, useShow, type Fault, type Planted, type V3 } from './helpers.ts';

const bin = useShow();
const folder = useFolders();
const DOC = docId(3);

interface Point { name: string; x: number; z: number; open: boolean }
const along = (count: number): number[] => Array.from({ length: count }, (_, k) => 12 + ((ARM - 14) * k) / (count - 1));
const onArm = (a: number, s: number, across: number): { x: number; z: number } => [{ x: s, z: across }, { x: -across, z: s }, { x: -s, z: -across }, { x: across, z: -s }][a]!;
const ARMS = [0, 1, 2, 3];
const SPREAD = Array.from({ length: 8 }, (_, k) => -5 + (10 * k) / 7);
const POINTS: Point[] = [
  ...ARMS.flatMap((a) => along(20).map((s, k) => ({ ...onArm(a, s, [-2, -1, 0.5, 2][k % 4]!), name: `carriageway of road ${a}`, open: true }))),
  ...ARMS.flatMap((a) => along(15).map((s, k) => ({ ...onArm(a, s, (k % 2 ? 1 : -1) * (HALF_ROAD + KERB.width / 2)), name: `kerb of road ${a}`, open: false }))),
  ...SPREAD.flatMap((x) => SPREAD.map((z) => ({ x, z, name: 'junction', open: Math.max(Math.abs(x), Math.abs(z)) < 2 }))).filter((p) => Math.abs(p.x) < 5 || Math.abs(p.z) < 5),
];

function rayFaults(planted?: Planted): (Fault & { open: boolean })[] {
  const items = { ...fourWay(), [GROUND]: plate({ height: 0, size: [120, 120], spacing: 1, tile: 40, lod_levels: 1 }, true) };
  const rays = POINTS.map((p) => ({ from: [p.x, 5, p.z], dir: [0, -1, 0] }));
  const [shown, built, cast] = run(bin(), scenarioOf(folder(), [DOC], [show(DOC, scene('Four roads that meet', items)), rows(DOC, [ROAD], ['positions', 'indices', 'parts']), { call: 'terrain_rays', doc: DOC, item: ROAD, rays }], planted));
  presented(shown!, 'four roads that meet on a plate');
  const surface = new Surface(meshOf(rowOf(built!, ROAD)).tris);
  expect(cast!['code'], `terrain_rays answers for the road: ${brief(cast)}`).toBeUndefined();
  const hits = arr(cast!['rays'], 'the rays\' hits').map((v) => obj(v, 'a ray\'s hits')['physics'] as V3 | null);
  expect(hits.length, 'one answer a ray').toBe(POINTS.length);
  return POINTS.map((p, k) => ({ open: p.open, at: `point ${k + 1} on the ${p.name} (x ${p.x.toFixed(3)}, z ${p.z.toFixed(3)})`, what: 'the ray down hits off the drawn surface', by: (hits[k]?.[1] ?? NaN) - (surface.top(p.x, p.z) ?? NaN) })).filter((f) => !(Math.abs(f.by) <= MM));
}

describe(`${AC[3]} a road collides where it draws`, () => {
  it(`${AC[3]} at 200 points on the road, its kerbs and its junction a physics ray down hits within 1 mm of the drawn surface`, () => {
    expect(POINTS.length).toBe(200);
    noFaults(rayFaults(), 'every ray hits where the road is drawn');
  }, TIMEOUT);

  it(`${AC[3]} the planted road that collides on the plate alone is hit 0.05 m under its surface and fails, naming the point`, () => {
    const under = rayFaults('road_collides_on_plate').filter((f) => f.open);
    expect(under.length, 'every point on the open carriageway is named').toBe(POINTS.filter((p) => p.open).length);
    for (const f of under) {
      expect(told(f)).toMatch(/^point \d+ on the (carriageway|junction)/);
      expect(Math.abs(f.by + SKIN), told(f)).toBeLessThanOrEqual(MM);
    }
  }, TIMEOUT);
});
