import { afterAll, describe, expect, it } from 'vitest';
import { docId, geometry, presented, run, scenarioOf, show as deepShow } from '../2014/helpers.ts';
import { strip } from '../506/helpers.ts';
import { GLOBE_M, clusterSet, faceRows, globeDoc, unitAt, type Eye } from './fixtures.ts';
import { AC, TIMEOUT, arr, binary, distance, none, num, numbers, obj, removeTemps, show, str, strings, temp, type JsonObject, type Vec } from './helpers.ts';

afterAll(removeTemps);

const ROWS = faceRows();
const UNIT = new Map<string, Vec>(ROWS.map((r) => [r.key, unitAt(r.lon, r.lat)]));
const EYES: Eye[] = [{ lon: 0, lat: 0, radii: 3 }, { lon: 180, lat: 0, radii: 3 }, { lon: 80, lat: 0, radii: 10 }, { lon: 100, lat: 0, radii: 10 }, { lon: 0, lat: 85, radii: 10 }, { lon: 90, lat: 0, radii: 3 }];
const nameOf = (eye: Eye): string => `from ${eye.lon}°E ${eye.lat}°N, ${eye.radii} radii out`;
const seenFrom = (eye: Eye): string[] => {
  const to = unitAt(eye.lon, eye.lat);
  return ROWS.filter((r) => UNIT.get(r.key)!.reduce((sum, v, i) => sum + v * to[i]!, 0) > 1 / eye.radii).map((r) => r.key);
};
const normalizedMean = (keys: string[]): Vec => {
  const sum = keys.reduce((s, key) => s.map((v, i) => v + UNIT.get(key)![i]!), [0, 0, 0]);
  return sum.map((v) => v / Math.hypot(...sum));
};

function eyeFailures(reply: JsonObject, eye: Eye): string[] {
  const what = nameOf(eye);
  const row = arr(reply['items'], `${what}: items`).map((r) => obj(r, 'an item')).find((r) => r['id'] === 'quakes');
  if (!row) return [`${what}: the geometry reply has no quakes: ${show(reply)}`];
  const failures: string[] = [];
  const drawn = strings(row['singles'], `${what}: singles`).slice();
  for (const c of arr(row['clusters'], `${what}: clusters`).map((v) => obj(v, 'a cluster'))) {
    const [key, members, at] = [str(c['key'], 'a cluster\'s key'), strings(c['members'], 'a cluster\'s members'), numbers(c['at'], 'a cluster\'s place')];
    drawn.push(...members);
    if (num(c['count'], 'a cluster\'s count') !== members.length) failures.push(`${what}: cluster ${key} counts ${show(c['count'])} rows and holds ${members.length}`);
    if (new Set(members.map((m) => m[0])).size > 1) failures.push(`${what}: cluster ${key} joins points at 0°E and at 180°E`);
    const off = distance(at.map((v) => v / GLOBE_M), normalizedMean(members));
    if (!(off <= 1e-9)) failures.push(`${what}: cluster ${key} stands ${off} radii from the normalized mean of its members' unit vectors`);
  }
  const want = seenFrom(eye).sort();
  if (show(drawn.sort(), 1e6) !== show(want, 1e6)) failures.push(`${what}: ${drawn.length} rows are drawn, want the ${want.length} on the near side`);
  return failures;
}

describe(`${AC[4]} five hundred points at 0°E and five hundred at 180°E on a globe`, () => {
  it(`${AC[4]} from six cameras no cluster holds points of both faces, only rows on the near side are drawn, and a cluster stands at the normalized mean of its members' unit vectors within 1e-9`, () => {
    const ids = EYES.map((_, i) => docId(1192 + i));
    const calls = EYES.flatMap((eye, i) => [deepShow(ids[i]!, strip(globeDoc(ids[i]!, `Quakes ${nameOf(eye)}`, eye, [clusterSet('quakes', ROWS, { radius: 8 }, 'ink')]))), geometry(ids[i]!, ['quakes'])]);
    const replies = run(binary('deep-show'), scenarioOf(temp('evidence'), ids, calls));
    EYES.forEach((eye, i) => presented(replies[2 * i]!, `the globe ${nameOf(eye)}`));
    expect(EYES.map((eye) => seenFrom(eye).length > 0), 'the cameras see one face, or neither').toEqual([true, true, true, true, true, false]);
    none(EYES.flatMap((eye, i) => eyeFailures(replies[2 * i + 1]!, eye)), 'the clusters on the globe');
  }, TIMEOUT);
});
