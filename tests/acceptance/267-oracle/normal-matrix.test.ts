import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CRITERIA, OUTLINE_SLACK, STREAK, TIMEOUT, drawnFrames, fmt, frameNumbered, meshRows, none, norm, outline, readLinear, requireGpu, run, shadeProblems, streakCall,
  streakDoc, streakPoints, unit, useBins, useDir, writeJson, type M3, type StreakPoint, type V3,
} from '../267/helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const HERE = dirname(fileURLToPath(import.meta.url));
const STORED = (JSON.parse(readFileSync(join(HERE, 'case.json'), 'utf8')) as { stored: { matrix4: number[][]; normal_matrix: number[][] } }).stored;
const ID = `AC6 ${CRITERIA[6]}`;

const upper = (m4: number[][]): M3 => [0, 1, 2].map((r) => [0, 1, 2].map((c) => m4[r]![c]!)) as M3;
const transpose = (m: M3): M3 => [0, 1, 2].map((r) => [0, 1, 2].map((c) => m[c]![r]!)) as M3;
function inverse(m: M3): M3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [
    [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ];
}
const normalMatrix = (m4: number[][]): M3 => transpose(inverse(upper(m4)));
const apply = (m: M3, v: V3): V3 => [0, 1, 2].map((r) => m[r]![0]! * v[0] + m[r]![1]! * v[1] + m[r]![2]! * v[2]) as V3;
const affine = (m: M3): number[][] => [...m.map((row) => [...row, 0]), [0, 0, 0, 1]];

function facing(back: M3, across: [number, number]): V3 | null {
  const fixed = apply(back, [across[0], across[1], 0]);
  const along = apply(back, [0, 0, 1]);
  const [qa, qb, qc] = [along[0] ** 2 + along[1] ** 2 + along[2] ** 2, 2 * (fixed[0] * along[0] + fixed[1] * along[1] + fixed[2] * along[2]), fixed[0] ** 2 + fixed[1] ** 2 + fixed[2] ** 2 - 1];
  const disc = qb * qb - 4 * qa * qc;
  if (!(disc > 0)) return null;
  const depth = (-qb + Math.sqrt(disc)) / (2 * qa);
  return [fixed[0] + depth * along[0], fixed[1] + depth * along[1], fixed[2] + depth * along[2]];
}

describe(`${ID} oracle: the upstream normal-matrix test, held against the stretched sphere our program draws`, () => {
  it(`${ID} oracle: the inverse transpose of the upper 3 × 3 gives the upstream test's stored normal matrix from its stored matrix, and, from the transform our program reports for the stretched sphere, the normals its radiance is proportional to within 1% at 16 points`, () => {
    const ported = normalMatrix(STORED.matrix4);
    const stored = STORED.normal_matrix;
    const apart = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => Math.abs(ported[r]![c]! - stored[r]![c]!)));
    expect(Math.max(...apart), `the rule as written here gives the upstream test's expected matrix from its 4 × 4 matrix: ${JSON.stringify(ported)} against ${JSON.stringify(stored)}`).toBeLessThan(1e-12);

    requireGpu();
    const d = dir();
    const calls = [true, false].map((lit) => streakCall(writeJson(d, `streak-${lit ? 'lit' : 'unlit'}.json`, streakDoc(STREAK.speed, lit))));
    const replies = run(bins.bin('deep-gpu'), d, calls);
    const [litFrame, unlitFrame] = replies.map((r, i) => frameNumbered(drawnFrames(r, i === 0 ? 'the stretched sphere, lit' : 'the stretched sphere, unlit'), STREAK.frame, 'the stretched sphere'));
    const rows = meshRows(litFrame!, 'streak', 'the stretched sphere');
    expect(rows.length, 'the stretched sphere is one mesh particle').toBe(1);
    const ours = rows[0]!.linear;
    const shape = outline(readLinear(d, unlitFrame!, STREAK.size, 'the stretched sphere, unlit'));
    const long = 2 * STREAK.radius * norm(ours[0]);
    expect(Math.abs(long - shape.length), `the transform our program reports makes the sphere ${fmt(long, 4)} m long along x, and it draws ${fmt(shape.length, 4)} m long`).toBeLessThanOrEqual(OUTLINE_SLACK);
    expect(Math.abs(long - STREAK.long), `the reported transform makes the sphere ${fmt(long, 4)} m long along x, not ${STREAK.long} m`).toBeLessThanOrEqual(OUTLINE_SLACK);

    const back = inverse(ours);
    const normals = normalMatrix(affine(ours));
    const points = streakPoints(shape.centre, STREAK.times);
    const own = new Map<StreakPoint, V3>();
    const fails: string[] = [];
    points.forEach((p, k) => {
      const local = facing(back, p.across);
      if (local === null) fails.push(`${STREAK.material}: point ${k} at pixel (${p.pixel.join(', ')}) lies off the shape the reported transform draws`);
      else own.set(p, unit(apply(normals, local)));
    });
    const lit = readLinear(d, litFrame!, STREAK.size, 'the stretched sphere, lit');
    fails.push(...shadeProblems(lit, points.filter((p) => own.has(p)), (p) => own.get(p)!, 'the stretched sphere, by the upstream rule'));
    none(fails, 'radiance against n · l for the normal matrix of the reported transform');
  }, TIMEOUT);
});
