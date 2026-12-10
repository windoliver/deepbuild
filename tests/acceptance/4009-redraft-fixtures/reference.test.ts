import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CASES, NEW_STEPS, POINTS, SIZE, TOLERANCE, TRIPLANAR_CASE, WEIGHT_SUM_TOLERANCE, channel, drawCases, parityProblems, requireGpu, run, shown, useBin, useOut, type JsonObject } from './helpers.ts';

const ID = '#4009.29b97315';
const bin = useBin();
const out = useOut();

function offByMoreThan(g: Buffer, c: Buffer, tolerance: number): { off: number; worst: number } {
  let off = 0; let worst = 0;
  for (let i = 0; i < g.length / 4; i++) {
    const e = Math.abs(g.readFloatLE(i * 4) - c.readFloatLE(i * 4));
    if (!(e <= tolerance)) { off++; worst = Number.isNaN(e) ? Infinity : Math.max(worst, e); }
  }
  return { off, worst };
}

describe(`${ID} every new 3D procedural step matches its CPU reference within 1e-4 over 4,096 seeded points`, () => {
  it(`${ID} steps_reference runs every new step over its 64 × 64 seeded grid and the GPU lands within 1e-4 of the f64 reference on every value`, () => {
    requireGpu();
    const dir = out();
    const [ref] = run(bin(), dir, [{ call: 'steps_reference' }]) as [JsonObject];
    expect(ref['code'], `steps_reference answered: ${shown(ref)}`).toBeUndefined();
    const rows = (Array.isArray(ref['steps']) ? ref['steps'] : []) as JsonObject[];
    const failed = (Array.isArray(ref['failed']) ? ref['failed'] : []) as JsonObject[];
    expect(failed.filter((r) => NEW_STEPS.includes(String(r['op']))), 'no new step failed to run').toEqual([]);
    const problems: string[] = [];
    for (const name of NEW_STEPS) {
      const row = rows.find((r) => r['op'] === name);
      if (!row) { problems.push(`${name}: no reference run`); continue; }
      const size = row['size'] as number[];
      const g = readFileSync(join(dir, `${String(row['gpu'])}.f32`));
      const c = readFileSync(join(dir, `${String(row['cpu'])}.f32`));
      if (size[0]! * size[1]! < POINTS || g.length !== size[0]! * size[1]! * 16 || c.length !== g.length) { problems.push(`${name}: ${shown(size)} points, files of ${g.length} and ${c.length} bytes`); continue; }
      const { off, worst } = offByMoreThan(g, c, TOLERANCE);
      if (off) problems.push(`${name}: ${off} values past ${TOLERANCE}, worst ${worst}`);
    }
    expect(problems, 'each new step against its CPU reference').toEqual([]);
  }, 3_600_000);

  it(`${ID} each procedural step and variant over 4,096 seeded 3D points matches within 1e-4, and triplanar_sample's weights sum to 1 within 1e-5`, () => {
    requireGpu();
    const drawn = drawCases(bin(), out(), CASES);
    expect(parityProblems(drawn), 'each case against its CPU reference').toEqual([]);
    const flat = drawn.filter((d) => new Set(channel(d.cpu, 0)).size < 2).map((d) => d.c.name);
    expect(flat, 'each case varies over the seeded points').toEqual([]);
    const tri = drawn.find((d) => d.c === TRIPLANAR_CASE)!;
    for (const [side, px] of [['GPU', tri.gpu], ['CPU', tri.cpu]] as const) {
      const sums = channel(px, 3);
      const off = sums.map((s, i) => ({ i, s })).filter(({ s }) => !(Math.abs(s - 1) <= WEIGHT_SUM_TOLERANCE));
      expect(off.slice(0, 5), `${side}: ${off.length} of ${SIZE * SIZE} points whose triplanar weights don't sum to 1 within ${WEIGHT_SUM_TOLERANCE}`).toEqual([]);
    }
  }, 3_600_000);
});
