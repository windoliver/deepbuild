import { describe, expect, it } from 'vitest';
import { ROAD, TAGGED, UNTAGGED, realRoads } from './fixtures.ts';
import { AC, TIMEOUT, brief, claimOf, docId, isObject, none, presented, requirementRow, run, scenarioOf, show, useFolders, useShow, verdict, type JsonObject, type Planted } from './helpers.ts';

const bin = useShow();
const folder = useFolders();
const DOC = docId(6);

function marked(planted?: Planted): { row: JsonObject; faults: { road: string; text: string }[] } {
  const [shown, judged] = run(bin(), { ...scenarioOf(folder(), [DOC], [show(DOC, realRoads()), verdict(6)], planted), claims: claimOf(DOC, 6, { kind: 'honest_numbers' }) });
  presented(shown!, 'the surveyed roads');
  const row = requirementRow(judged!, 6);
  const marks = (Array.isArray(row['certainty']) ? row['certainty'] : []).filter(isObject).map((m) => ({ item: String(m['item']), kind: m['kind'] }));
  return { row, faults: TAGGED.flatMap(({ curve }, k) => {
    const own = marks.filter((m) => m.item.startsWith(`${ROAD}#line.${k}.`));
    const kind = UNTAGGED.includes(curve) ? 'inferred' : 'documented';
    const wrong = own.length ? own.filter((m) => m.kind !== kind).map((m) => `${m.item} is marked ${String(m.kind)}`) : ['none of its parts is marked'];
    return wrong.map((w) => ({ road: curve, text: `${curve}: ${w}, not ${kind}` }));
  }) };
}

describe(`${AC[6]} in a document that depicts something real, a road whose width was guessed says so`, () => {
  it(`${AC[6]} of twelve lines the three with no width tag have every part marked inferred, and the other nine documented`, () => {
    const { row, faults } = marked();
    none(faults.map((f) => f.text), 'each road\'s parts carry its own mark');
    expect(row['result'], `the honest-numbers row passes: ${brief(row, 3000)}`).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[6]} the planted builder that marks every part documented fails the fixture, naming the three roads`, () => {
    const { faults } = marked('road_marks_all_documented');
    expect([...new Set(faults.map((f) => f.road))]).toEqual(UNTAGGED);
    expect(faults[0]!.text).toMatch(/^road_c: roads#line\.2\..* is marked documented, not inferred$/);
  }, TIMEOUT);
});
