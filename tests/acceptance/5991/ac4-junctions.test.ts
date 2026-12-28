import { describe, expect, it } from 'vitest';
import { CORNER, HALF_ROAD, KERB, PAVEMENT, ROAD, fourWay, tee } from './fixtures.ts';
import { AC, JOINED, MM, Surface, TIMEOUT, arr, brief, claimOf, docId, isObject, meshOf, noFaults, openInside, partsNamed, presented, requirementRow, rowOf, rows, run, scenarioOf, scene, show, useFolders, useShow, verdict, type Fault, type JsonObject, type Mesh, type Planted } from './helpers.ts';

const bin = useShow();
const folder = useFolders();
const AUDIT: JsonObject = { kind: 'geometry.audit', scope: 'scene', tolerance: { sunk: JOINED }, support: { floating: [ROAD] } };
interface Junction { name: string; doc: string; n: number; items: () => Record<string, JsonObject>; corners: [number, number][] }
const JUNCTIONS: Junction[] = [
  { name: 'the four-way junction', doc: docId(41), n: 41, items: fourWay, corners: [[1, 1], [-1, 1], [-1, -1], [1, -1]] },
  { name: 'the T junction', doc: docId(42), n: 42, items: tee, corners: [[1, 1], [-1, 1]] },
];
const CENTRE = HALF_ROAD + CORNER;
const OUTER = HALF_ROAD + KERB.width + PAVEMENT;

function audited(planted?: Planted): { j: Junction; mesh: () => Mesh; row: JsonObject }[] {
  const calls = JUNCTIONS.flatMap((j) => [show(j.doc, scene(j.name, j.items())), rows(j.doc, [ROAD], ['positions', 'indices', 'parts']), verdict(j.n)]);
  const claims = Object.assign({}, ...JUNCTIONS.map((j) => claimOf(j.doc, j.n, AUDIT))) as JsonObject;
  const replies = run(bin(), { ...scenarioOf(folder(), JUNCTIONS.map((j) => j.doc), calls, planted), claims });
  return JUNCTIONS.map((j, k) => {
    presented(replies[3 * k]!, j.name);
    return { j, mesh: () => meshOf(rowOf(replies[3 * k + 1]!, ROAD)), row: requirementRow(replies[3 * k + 2]!, j.n) };
  });
}
const overlaps = (row: JsonObject): string[][] => (Array.isArray(row['issues']) ? row['issues'] : []).filter(isObject).filter((i) => i['code'] === 'geometry.overlap').map((i) => (Array.isArray(i['ids']) ? i['ids'].map(String) : []));

function unpaved(j: Junction, surface: Surface): Fault[] {
  const paved = (x: number, z: number, by: number): boolean => {
    if (Math.abs(z) <= OUTER + by || (Math.abs(x) <= OUTER + by && (z > 0 || j.corners.length === 4))) return true;
    const turns = j.corners.some(([cx, cz]) => cx * x > 0 && cz * z > 0);
    return turns && Math.max(Math.abs(x), Math.abs(z)) < CENTRE && Math.hypot(CENTRE - Math.abs(x), CENTRE - Math.abs(z)) >= CORNER - KERB.width - PAVEMENT - by;
  };
  const across = Array.from({ length: 97 }, (_, k) => -12 + k / 4);
  return across.flatMap((x) => across.map((z) => ({ x, z }))).filter(({ x, z }) => paved(x, z, -0.02) && surface.top(x, z) === null)
    .map(({ x, z }) => ({ at: `${j.name}, x ${x}, z ${z}`, what: 'isn\'t paved', by: Math.hypot(x, z) }));
}
function cornerFaults(j: Junction, surface: Surface): Fault[] {
  return j.corners.flatMap(([cx, cz]) => Array.from({ length: 23 }, (_, k) => ((k + 1) * 3.75 * Math.PI) / 180).flatMap((a) => {
    const height = (r: number): number => surface.top(cx * (CENTRE - r * Math.cos(a)), cz * (CENTRE - r * Math.sin(a))) ?? NaN;
    const at = `${j.name}, the corner at x ${cx * CENTRE}, z ${cz * CENTRE}, ${((a * 180) / Math.PI).toFixed(2)}° round`;
    return [
      { at, what: 'the kerb doesn\'t stand 1 cm inside its 4 m arc', by: height(CORNER - 0.01) - KERB.height },
      { at, what: 'the carriageway doesn\'t start 1 cm outside its 4 m arc', by: height(CORNER + 0.01) },
    ];
  })).filter((f) => !(Math.abs(f.by) <= MM));
}

describe(`${AC[4]} a four-way and a T junction close on each road's end`, () => {
  it(`${AC[4]} neither junction has an open edge or a hole, no two parts overlap by more than 0.1 mm in the geometry audit, and each kerb corner lies on a 4 m arc within 1 cm`, () => {
    for (const { j, mesh, row } of audited()) {
      const m = mesh();
      const surface = new Surface(m.tris);
      expect(partsNamed(m, /^node\.\d+\.junction$/).length, `${j.name} is meshed as a junction part`).toBeGreaterThan(0);
      noFaults(openInside(m.tris, j.name), `${j.name} has no open edge between its parts`);
      noFaults(unpaved(j, surface), `${j.name} is paved from road to road`);
      noFaults(cornerFaults(j, surface), `${j.name}'s kerb corners lie on 4 m arcs`);
      expect([row['result'], overlaps(row)], `${j.name} passes the geometry audit: ${brief(row, 3000)}`).toEqual(['PASS', []]);
    }
  }, TIMEOUT);

  it(`${AC[4]} the planted builder that runs each road to its line's end overlaps them and fails the audit, naming the junction`, () => {
    for (const { j, row } of audited('road_runs_to_line_end')) {
      expect(row['result'], `${j.name} fails the geometry audit: ${brief(row, 3000)}`).toBe('FAIL');
      expect(overlaps(row).flat().some((id) => /^roads#node\.\d+\./.test(id)), `an overlap names ${j.name}: ${brief(row, 3000)}`).toBe(true);
    }
  }, TIMEOUT);
});
