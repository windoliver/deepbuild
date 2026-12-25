import { afterAll, describe, expect, it } from 'vitest';
import { FAN_BUCKET, LOOK, SPOT, fanDoc, fanRows } from './fixtures.ts';
import { AC, TIMEOUT, clusteredOf, none, obj, removeTemps, render, show, strings, type JsonObject, type Vec } from './helpers.ts';

afterAll(removeTemps);

const ROWS = fanRows();
const KEYS = ROWS.map((r) => r.key);
const DOC = fanDoc(ROWS);
const GOLDEN_DEG = 180 * (3 - Math.sqrt(5));
const FANNED = 4 * 2 ** FAN_BUCKET;
const ask = (zoom: number, pick?: Vec): JsonObject => ({ doc: DOC, item: 'fires', t: 0, look: LOOK, view: { zoom }, ...(pick ? { pick } : {}) });
const pickedAt = (zoom: number, points: Vec[]): JsonObject[] => render('geometry', points.map((p) => ask(zoom, p))).map((answer, i) => obj(answer['picked'], `the pick at ${show(points[i])}`));

function spiralFailures(places: Vec[]): string[] {
  const arms = places.map(([x, y]) => ({ r: Math.hypot(x! - SPOT[0], y! - SPOT[1]), turn: (Math.atan2(y! - SPOT[1], x! - SPOT[0]) * 180) / Math.PI })).sort((a, b) => a.r - b.r).filter((arm) => arm.r > 1e-9);
  if (arms.length < places.length - 1) return [`${places.length - arms.length} of ${places.length} marks draw on the spot itself`];
  const turns = arms.slice(1).map((arm, i) => (arm.turn - arms[i]!.turn + 720) % 360);
  const way = turns[0]! < 180 ? GOLDEN_DEG : 360 - GOLDEN_DEG;
  return turns.flatMap((turn, i) => (Math.abs(turn - way) <= 0.1 ? [] : [`mark ${i + 2} from the spot turns ${turn.toFixed(3)}° from the one before, want ${way.toFixed(3)}°`]));
}

describe(`${AC[3]} twelve rows at one spot`, () => {
  it(`${AC[3]} at max_bucket they fan out on a golden-angle spiral of 12 marks and a pick on each returns its own key; a bucket below they are one cluster whose pick returns all 12`, () => {
    const below = clusteredOf(render('geometry', [ask(1.5 * 2 ** (FAN_BUCKET - 1))])[0]!, 'the bucket below');
    expect(below.clusters.map((c) => c.count), 'one cluster of 12 a bucket below').toEqual([12]);
    const [whole] = pickedAt(1.5 * 2 ** (FAN_BUCKET - 1), [below.clusters[0]!.at]);
    expect([whole!['id'], strings(whole!['keys'], 'the picked keys').sort()], 'the cluster\'s pick').toEqual([`fires#${below.clusters[0]!.key}`, KEYS]);

    const fan = clusteredOf(render('geometry', [ask(FANNED)])[0]!, 'max_bucket');
    expect([fan.bucket, fan.clusters.length, fan.singles.slice().sort()], 'at max_bucket every row draws on its own').toEqual([FAN_BUCKET, 0, KEYS]);
    const places = KEYS.map((key) => fan.places[key]!);
    none(spiralFailures(places), 'the golden-angle spiral');
    none(pickedAt(FANNED, places).flatMap((picked, i) => (picked['id'] === `fires#${KEYS[i]}` && show(picked['keys']) === show([KEYS[i]]) ? [] : [`the pick at ${KEYS[i]}'s mark answers ${show(picked)}`])), 'the 12 picks');
  }, TIMEOUT);
});
