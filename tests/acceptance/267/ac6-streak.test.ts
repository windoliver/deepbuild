import { describe, expect, it } from 'vitest';
import {
  OUTLINE_SLACK, STREAK, TIMEOUT, ac, dot, drawnFrames, failsNaming, fmt, frameNumbered, none, outline, ownNormal, readLinear, requireGpu, run, scaledNormal,
  shadeProblems, streakCall, streakDoc, streakPoints, useBins, useDir, writeJson, type Linear, type Outline, type Planted,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
interface Drawn { lit: Linear; shape: Outline }
interface Streaks { moving: Drawn; resting: Drawn }
let right: Streaks | null = null;

function streaks(planted?: Planted): Streaks {
  requireGpu();
  const d = dir();
  const sides = [[STREAK.speed, true], [STREAK.speed, false], [0, true], [0, false]] as const;
  const calls = sides.map(([speed, lit]) => streakCall(writeJson(d, `streak-${speed}-${lit ? 'lit' : 'unlit'}.json`, streakDoc(speed, lit))));
  const replies = run(bins.bin('deep-gpu'), d, calls, planted ? { planted } : {});
  const linear = sides.map(([speed, lit], i) => {
    const what = `the sphere at ${speed} m/s, ${lit ? 'lit by the sun' : 'unlit'}`;
    return readLinear(d, frameNumbered(drawnFrames(replies[i]!, what), STREAK.frame, what), STREAK.size, what);
  });
  return { moving: { lit: linear[0]!, shape: outline(linear[1]!) }, resting: { lit: linear[2]!, shape: outline(linear[3]!) } };
}
const rightStreaks = (): Streaks => (right ??= streaks());

function lengthProblems(s: Streaks): string[] {
  const out: string[] = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= OUTLINE_SLACK;
  const size = (o: Outline): string => `${fmt(o.length, 3)} m long and ${fmt(o.height, 3)} m across (${o.pixels} pixels)`;
  if (!near(s.resting.shape.length, 2 * STREAK.radius) || !near(s.resting.shape.height, 2 * STREAK.radius)) out.push(`streak: at rest it draws ${size(s.resting.shape)}, not ${2 * STREAK.radius} m each way`);
  if (!near(s.moving.shape.length, STREAK.long) || !near(s.moving.shape.height, 2 * STREAK.radius)) out.push(`streak: at ${STREAK.speed} m/s it draws ${size(s.moving.shape)}, not ${STREAK.long} m long and ${2 * STREAK.radius} m across`);
  const times = s.moving.shape.length / s.resting.shape.length;
  if (!(Math.abs(times - STREAK.times) <= 0.2)) out.push(`streak: at ${STREAK.speed} m/s it draws ${fmt(times, 3)} times its length at rest, not ${STREAK.times} times`);
  return out;
}
function shadingProblems(s: Streaks): string[] {
  const still = streakPoints(s.resting.shape.centre, 1);
  const stretched = streakPoints(s.moving.shape.centre, STREAK.times);
  return [
    ...shadeProblems(s.resting.lit, still, (p) => ownNormal(p, 1), 'the sphere at rest'),
    ...shadeProblems(s.moving.lit, stretched, (p) => ownNormal(p, STREAK.times), `the sphere at ${STREAK.speed} m/s`),
  ];
}

describe(`${ac(6)} a stretched sphere draws six times its length and shades by the ellipsoid's own normal`, () => {
  it(`${ac(6)} (length) a sphere mesh of radius 1 m moving at 10 m/s along x with stretch: {shutter: 1} draws 12 m long, six times its length`, () => {
    none(lengthProblems(rightStreaks()), 'the drawn outline of the sphere at rest and at 10 m/s');
  }, TIMEOUT);

  it(`${ac(6)} (radiance) lit only by a sun along (1, 1, 0) ÷ √2 with a white diffuse material and no ambient light, its linear radiance at 16 sampled surface points with x0 in 0.3 to 0.9 and n · l above 0.2 is proportional to n · l for normalize(x0 ÷ 6, y0, z0), within 1%`, () => {
    const s = rightStreaks();
    const points = streakPoints(s.moving.shape.centre, STREAK.times);
    const apart = points.map((p) => dot(scaledNormal(p, STREAK.times), STREAK.light) / dot(ownNormal(p, STREAK.times), STREAK.light));
    expect(points.filter((p) => p.sphere[0] < 0.3 || p.sphere[0] > 0.9 || dot(ownNormal(p, STREAK.times), STREAK.light) <= 0.2).length, 'sampled points outside the criterion\'s bounds').toBe(0);
    expect((Math.max(...apart) - Math.min(...apart)) / Math.min(...apart), 'the sixteen points tell the scale\'s own normals from the inverse scale\'s: their n · l ratios spread by more than 20%').toBeGreaterThan(0.2);
    none(shadingProblems(s), 'radiance against n · l at the sixteen points');
  }, TIMEOUT);

  it(`${ac(6)} (planted) a stretch that transforms its normals by the scale itself, normalize(6 × x0, y0, z0), misses that bound there and fails, naming the material`, () => {
    const s = streaks('stretch_normals_by_scale');
    none(lengthProblems(s), 'the planted stretch_normals_by_scale still draws 12 m long');
    failsNaming(shadingProblems(s), [`${STREAK.material}: point`, `the sphere at ${STREAK.speed} m/s`], 'the planted stretch_normals_by_scale');
  }, TIMEOUT);
});
