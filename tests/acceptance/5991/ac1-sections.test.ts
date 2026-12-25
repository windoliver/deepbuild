import { describe, expect, it } from 'vitest';
import { BANK, BEND_LINE, HALF_ROAD, KERB, ROAD, SECTIONS, bendItems } from './fixtures.ts';
import { AC, MM, Surface, TIMEOUT, arr, docId, meshOf, noFaults, obj, partsNamed, presented, rowOf, rows, run, scenarioOf, scene, show, told, useFolders, useShow, type Fault, type Planted, type V3 } from './helpers.ts';

const bin = useShow();
const folder = useFolders();
const DOC = docId(1);
const LIFT = HALF_ROAD * Math.tan((BANK * Math.PI) / 180);

function sectionFaults(planted?: Planted): Fault[] {
  const calls = [show(DOC, scene('A banked bend on a grade', bendItems())), rows(DOC, [ROAD], ['positions', 'indices', 'parts']), { call: 'geometry', doc: DOC, items: [BEND_LINE], at: SECTIONS.map((s) => s.u) }];
  const [shown, built, line] = run(bin(), scenarioOf(folder(), [DOC], calls, planted));
  presented(shown!, 'the banked bend');
  const mesh = meshOf(rowOf(built!, ROAD));
  const [carriageway, kerb] = [new Surface(partsNamed(mesh, /\.carriageway$/)), new Surface(partsNamed(mesh, /\.kerb$/))];
  const at = arr(rowOf(line!, BEND_LINE)['at'], 'the line\'s points').map((v) => obj(v, 'a point of the line'));
  const read = SECTIONS.map((s, k) => {
    const [p, t] = [at[k]!['point'] as V3, at[k]!['tangent'] as V3];
    const flat = Math.hypot(t[0], t[2]);
    const beside = (across: number, on: Surface): number => on.extended(p[0] - (across * t[2]) / flat, p[2] + (across * t[0]) / flat) ?? NaN;
    return { ...s, name: `section ${k + 1} (u ${s.u.toFixed(3)}, ${s.banked ? 'in the bend' : 'on the straight'})`, line: p[1], over: beside(0, carriageway), edges: [-1, 1].map((side) => ({ side, y: beside(side * HALF_ROAD, carriageway), kerb: beside(side * HALF_ROAD, kerb) })) };
  });
  const bend = read.find((s) => s.banked)!;
  const raised = Math.sign(bend.edges[1]!.y - bend.edges[0]!.y);
  return read.flatMap((s) => [
    { at: s.name, what: 'the surface over the line stands off the line\'s height', by: s.over - s.line },
    ...s.edges.flatMap((e) => [
      { at: s.name, what: `the surface ${HALF_ROAD} m to side ${e.side} stands off its height`, by: e.y - s.line - (s.banked ? e.side * raised * LIFT : 0) },
      { at: s.name, what: `the kerb top on side ${e.side} stands off ${KERB.height} m over the carriageway's edge`, by: e.kerb - e.y - KERB.height },
    ]),
  ]).filter((f) => !(Math.abs(f.by) <= MM));
}

describe(`${AC[1]} a carriageway on a 6% grade is level across on the straight and banked about its centre line in the bend`, () => {
  it(`${AC[1]} at 50 sections the surface over the line, 3.5 m either side of it and each kerb top stand where the line, the bank and the kerb put them, within 1 mm`, () => {
    noFaults(sectionFaults(), 'every section stands where the line and its bank put it');
  }, TIMEOUT);

  it(`${AC[1]} the planted builder that banks about the inner edge lifts the surface over the line by 0.368 m and fails, naming the section`, () => {
    const over = sectionFaults('road_banks_about_inner_edge').filter((f) => f.what.startsWith('the surface over the line'));
    expect(over.length, 'every section in the bend is named, and no other').toBe(SECTIONS.filter((s) => s.banked).length);
    for (const f of over) {
      expect(told(f)).toMatch(/^section \d+ \(u 0\.\d+, in the bend\)/);
      expect(Math.abs(f.by - 0.368), told(f)).toBeLessThanOrEqual(MM);
    }
  }, TIMEOUT);
});
