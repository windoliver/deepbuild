import { describe, expect, it } from 'vitest';
import { PLAIN_LOOK, useDir, useGpu, writeJson } from '../446/helpers.ts';
import {
  AC, TIMEOUT, arr, corners, edgeDistance, hull, inconclusive, inside, isObject, none, num, obj, projectAlong, projectFrom, requireMetal, runGpu, show, str, sunRays,
  type GpuPlanted, type JsonObject, type JsonValue, type Vec3, type XZ,
} from './helpers.ts';
import { CARD, CUBE, LAMP, SESSION_SIZE, SUN45, VILLAGE_SUN, cardSession, cubeSession, village, villageSession } from './fixtures.ts';

const ID = AC[6];
const bin = useGpu();
const dir = useDir();
const POINTS = 400;
const MARGIN = 0.1;

interface Fixture { name: string; doc: () => JsonObject; light: string; within: [Vec3, Vec3]; outlines: () => XZ[][] }
const FIXTURES: Fixture[] = [
  { name: 'cube', doc: cubeSession, light: 'sun45', within: [[-1, 0, -2], [5, 0, 3]], outlines: () => [hull(corners(CUBE.size, CUBE.pos).map((p) => projectAlong(p, sunRays(SUN45))))] },
  { name: 'card', doc: cardSession, light: 'lamp', within: [[-3, 0, -3], [3, 0, 3]], outlines: () => [hull(corners(CARD.size, CARD.pos).map((p) => projectFrom(p, LAMP)))] },
  { name: 'village', doc: villageSession, light: 'sun', within: [[-24, 0, -15], [24, 0, 15]], outlines: () => village().map((h) => hull(corners(h.size, h.pos).map((p) => projectAlong(p, sunRays(VILLAGE_SUN))))) },
];

interface Reading { point: Vec3; lit: boolean; value: number; hidden: number }
const vec3 = (v: JsonValue | undefined, what: string): Vec3 => {
  const a = arr(v, what).map((x, i) => num(x, `${what}[${i}]`));
  expect(a.length, `${what} is a vec3`).toBe(3);
  return a as Vec3;
};
function readingOf(v: JsonValue | undefined, what: string): Reading {
  const o = obj(v, what);
  expect(typeof o['lit'], `${what}.lit is a boolean: ${show(o)}`).toBe('boolean');
  return { point: vec3(o['point'], `${what}.point`), lit: o['lit'] as boolean, value: num(o['value'], `${what}.value`), hidden: num(o['hidden'], `${what}.hidden`) };
}
const agrees = (r: Reading): boolean => r.hidden > 0 && (r.lit ? Math.abs(r.value - r.hidden) <= 0.02 * r.hidden : r.value <= 0.02 * r.hidden);

function agree(f: Fixture, planted?: GpuPlanted): JsonObject {
  requireMetal('shade.agree');
  const out = dir();
  const [reply] = runGpu(bin(), out, [{
    call: 'shade_agree', doc: writeJson(out, `shade-${f.name}`, f.doc()), look: PLAIN_LOOK, size: SESSION_SIZE, light: f.light,
    receiver: { item: f.name === 'village' ? 'ground' : 'floor', point: [0, 0, 0], normal: [0, 1, 0] }, within: f.within, points: POINTS, seed: 6006, margin: MARGIN,
  }], planted);
  if (reply!['code'] === 'unsupported_platform' || reply!['code'] === 'gpu_unavailable') inconclusive(`shade.agree on the ${f.name} reports ${String(reply!['code'])}`);
  expect(reply!['code'], `shade.agree on the ${f.name} answers, not refuses: ${show(reply)}`).toBeUndefined();
  expect(reply!['check'], `the ${f.name}'s reply names the check`).toBe('shade.agree');
  return reply!;
}
function readingFailures(f: Fixture, reply: JsonObject): string[] {
  const out: string[] = [];
  if (reply['result'] !== 'PASS') out.push(`shade.agree on the ${f.name} answers ${String(reply['result'])}: ${show(reply['reason'] ?? null)}`);
  const readings = arr(reply['points'], `the ${f.name}: points`).map((p, i) => readingOf(p, `the ${f.name}: points[${i}]`));
  if (readings.length !== POINTS) out.push(`the ${f.name}: ${readings.length} points, want ${POINTS}`);
  const outlines = f.outlines();
  for (const r of readings) {
    const q: XZ = [r.point[0], r.point[2]];
    const at = `the ${f.name}'s point ${JSON.stringify(r.point)}`;
    if (Math.abs(r.point[1]) > 1e-9 || q[0] < f.within[0][0] - 1e-9 || q[0] > f.within[1][0] + 1e-9 || q[1] < f.within[0][2] - 1e-9 || q[1] > f.within[1][2] + 1e-9) out.push(`${at} isn't on the floor inside the sampled box`);
    const near = Math.min(...outlines.map((o) => edgeDistance(o, q)));
    if (near < MARGIN - 1e-6) out.push(`${at} is ${near.toFixed(4)} m from an outline's edge, under ${MARGIN} m`);
    const shadowed = outlines.some((o) => inside(o, q));
    if (r.lit === shadowed) out.push(`${at}: lit answers ${String(r.lit)}, but the light's rays ${shadowed ? 'meet' : 'miss'} a caster there`);
    if (!agrees(r)) out.push(`${at}: lit ${String(r.lit)} reads ${r.value} with the caster, ${r.hidden} with it hidden`);
  }
  if (!readings.some((r) => r.lit) || !readings.some((r) => !r.lit)) out.push(`the ${f.name}'s points are all ${readings[0]?.lit ? 'lit' : 'shadowed'}; the check reads both`);
  return out;
}

describe(`${ID} shade.agree holds the service's answers to the rendered shadow, read as numbers`, () => {
  it(`${ID} on the cube, card and village, 400 seeded points at least 0.1 m from an outline's edge each read under 2% of their hidden-caster value when lit says shadowed and within 2% of it when lit`, () => {
    none(FIXTURES.flatMap((f) => readingFailures(f, agree(f))), 'shade.agree\'s readings');
  }, TIMEOUT);

  it(`${ID} a planted service whose outline is shifted 0.3 m fails, naming the point and both values`, () => {
    const reply = agree(FIXTURES[0]!, 'shade_outline_shifted');
    expect(reply['result'], `shade.agree on the planted service fails: ${show(reply)}`).toBe('FAIL');
    expect(str(reply['reason'], 'the failure\'s reason').length, 'the failure gives a reason').toBeGreaterThan(0);
    expect(isObject(reply['first']), `the failure names its first point: ${show(reply)}`).toBe(true);
    const first = readingOf(reply['first'], 'the failure\'s first point');
    expect(agrees(first), `the named point ${JSON.stringify(first.point)} breaks the rule: lit ${String(first.lit)}, ${first.value} with the caster, ${first.hidden} hidden`).toBe(false);
  }, TIMEOUT);
});
