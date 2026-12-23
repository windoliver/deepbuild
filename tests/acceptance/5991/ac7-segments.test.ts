import { describe, expect, it } from 'vitest';
import { LONG_FROM, LONG_TO, PLATES, PLATE_SIDE, ROAD, SEGMENTS, longRoad, plateId } from './fixtures.ts';
import { AC, TIMEOUT, arr, docId, meshOf, noFaults, none, num, obj, openInside, presented, rowOf, rows, run, scenarioOf, show, useFolders, useShow, type JsonObject, type Planted } from './helpers.ts';

const bin = useShow();
const folder = useFolders();
const DOC = docId(7);
const LAND = Array.from({ length: PLATES }, (_, k) => plateId(k));
const REBUILT = [4, 5, 6];

interface Segment { segment: number; from: number; to: number; key: string }
interface Keys { segments: Segment[]; plates: string[] }
function keysOf(reply: JsonObject): Keys {
  const segments = arr(obj(rowOf(reply, ROAD)['road'], 'the row\'s road')['segments'], 'the road\'s segments').map((v) => {
    const s = obj(v, 'a segment');
    return { segment: num(s['segment'], 'segment'), from: num(s['from'], 'from'), to: num(s['to'], 'to'), key: String(s['key']) };
  });
  return { segments, plates: LAND.map((id) => String(obj(rowOf(reply, id)['meets'], `${id}'s meets`)['key'])) };
}
function edited(planted?: Planted): { before: Keys; after: Keys; mesh: JsonObject } {
  const keys = rows(DOC, [ROAD, ...LAND], ['road', 'meets']);
  const replies = run(bin(), scenarioOf(folder(), [DOC], [show(DOC, longRoad(false)), keys, rows(DOC, [ROAD], ['positions', 'indices', 'parts']), show(DOC, longRoad(true)), keys], planted));
  presented(replies[0]!, 'the long road');
  presented(replies[3]!, 'the long road with one point moved');
  return { before: keysOf(replies[1]!), after: keysOf(replies[4]!), mesh: replies[2]! };
}
const changedSegments = (a: Keys, b: Keys): number[] => b.segments.filter((s, k) => s.key !== a.segments[k]?.key).map((s) => s.segment);
function rebuildFaults(a: Keys, b: Keys): string[] {
  const changed = changedSegments(a, b);
  return changed.join() === REBUILT.join() ? [] : [`${changed.length} of ${b.segments.length} segments are rebuilt (${changed.join(', ') || 'none'}), not segments ${REBUILT.join(', ')}`];
}

describe(`${AC[7]} a long road builds in segments, and one moved point rebuilds its own and its neighbours'`, () => {
  it(`${AC[7]} 24 km over six plates builds in 12 segments with their own keys, seams within 0.1 mm, and moving a point in segment 5 rebuilds segments 4 to 6 and the plates they cross alone`, () => {
    const { before, after, mesh } = edited();
    expect(before.segments.map((s) => s.segment), 'the road builds in 12 segments').toEqual(Array.from({ length: SEGMENTS }, (_, k) => k + 1));
    expect(new Set(before.segments.map((s) => s.key)).size, 'each segment has its own key').toBe(SEGMENTS);
    none(before.segments.filter((s) => !(s.to - s.from <= 2000)).map((s) => `segment ${s.segment} is ${s.to - s.from} m`), 'no segment is longer than 2,000 m');
    const length = before.segments.at(-1)!.to;
    const xOf = (s: number): number => LONG_FROM + (s / length) * (LONG_TO - LONG_FROM);
    const seams = before.segments.slice(1).map((s) => xOf(s.from));
    noFaults(openInside(meshOf(rowOf(mesh, ROAD)).tris.filter((t) => seams.some((x) => t.some((p) => Math.abs(p[0] - x) < 40))), 'the seams'), 'neighbouring segments meet within 0.1 mm');

    none(rebuildFaults(before, after), 'the moved point rebuilds its segment and its neighbours');
    const [from, to] = [xOf(before.segments[REBUILT[0]! - 1]!.from), xOf(before.segments[REBUILT[2]! - 1]!.to)];
    expect(LAND.filter((_, k) => after.plates[k] !== before.plates[k]), 'the plates those segments cross are rebuilt, and no other').toEqual(LAND.filter((_, k) => PLATE_SIDE * k < to && PLATE_SIDE * (k + 1) > from));
  }, TIMEOUT);

  it(`${AC[7]} the planted builder with one key for the road rebuilds all 12 and fails, naming the count`, () => {
    const { before, after } = edited('road_one_key');
    expect(rebuildFaults(before, after)).toEqual([`12 of 12 segments are rebuilt (${Array.from({ length: SEGMENTS }, (_, k) => k + 1).join(', ')}), not segments 4, 5, 6`]);
  }, TIMEOUT);
});
