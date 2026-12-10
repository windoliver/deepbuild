import { describe, expect, it } from 'vitest';
import { AC, ASSET_TOOLS, DEFECTS, TIMEOUT, TOOL, addedDefects, doneWith, failedWith, namesOp, outputFile, plant, pointsIn, proof, reasonOf, receiptOf, runJob, sha256, worldOf } from './helpers.ts';
import { CUBE_A, CUBE_B, CUBE_VOLUMES, boxGlb, signedVolume } from './meshes.ts';

type Op = keyof typeof CUBE_VOLUMES;
const OPS: Op[] = ['union', 'intersect', 'difference'];
const world = () => worldOf('ac5', { plugins: [ASSET_TOOLS] });
const a = boxGlb(CUBE_A.name, CUBE_A.min, CUBE_A.max);
const b = boxGlb(CUBE_B.name, CUBE_B.min, CUBE_B.max);
const paramsOf = (op: Op) => ({ base: sha256(a), ops: [{ op, with: sha256(b) }] });
const INPUTS = [{ name: 'base', bytes: a }, { name: 'with', bytes: b }];
const near = (v: number, lo: number, hi: number) => v >= lo - 1e-3 && v <= hi + 1e-3;
const DISAGREE: Record<Op, (p: number[]) => boolean> = {
  union: (p) => near(p[0]!, 1, 1.5) && near(p[1]!, 0, 1) && near(p[2]!, 0, 1),
  intersect: (p) => near(p[0]!, 0, 0.5) && near(p[1]!, 0, 1) && near(p[2]!, 0, 1),
  difference: (p) => near(p[0]!, 0.5, 1) && near(p[1]!, 0, 1) && near(p[2]!, 0, 1),
};

describe(`${AC[5]} two 1 m cubes give the volumes their ops say, and a tool that returns the base unchanged fails all three`, () => {
  it(`${AC[5]} the cubes on ${TOOL.boolean} give a union of 1.5 m³, an intersection of 0.5 m³ and a difference of 0.5 m³ within 1e-9 relative, with every tested point agreeing`, async () => {
    const w = await world();
    for (const op of OPS) {
      const run = await runJob(w, 'boolean', TOOL.boolean, paramsOf(op), INPUTS);
      doneWith(run, `the cubes' ${op}`);
      const volume = signedVolume(outputFile(w, run, 'mesh'));
      const receipt = receiptOf(run);
      proof(`ac5-${op}.json`, { reply: run.value, volume });
      expect(Math.abs(volume / CUBE_VOLUMES[op] - 1), `the ${op}'s volume ${volume} against ${CUBE_VOLUMES[op]} m³`).toBeLessThanOrEqual(1e-9);
      expect(receipt['boolean.tested'], `the ${op}'s receipt holds the points tested, of 4,096 seeded`).toBeGreaterThanOrEqual(4000);
      expect(receipt['boolean.tested'], `the ${op}'s receipt holds the points tested, of 4,096 seeded`).toBeLessThanOrEqual(4096);
      expect(receipt['boolean.disagreed'], `the ${op}'s receipt holds the points that disagreed`).toBe(0);
    }
  }, TIMEOUT);

  it(`${AC[5]} the planted base-unchanged adds no defect and fails each of union, intersect and difference, naming ops[0], the op and a point where the base cube and the op differ`, async () => {
    const w = await world();
    const tool = await plant(w, 'boolean', 'base-unchanged', [a]);
    for (const op of OPS) {
      const run = await runJob(w, 'boolean', tool, paramsOf(op), INPUTS);
      proof(`ac5-unchanged-${op}.json`, run.value);
      failedWith(run, `the cubes' ${op} on ${tool}`);
      const reason = reasonOf(run);
      expect(addedDefects(run, `the ${op} on ${tool}`), `defects the unchanged base adds in its ${op}`).toEqual([]);
      expect(DEFECTS.filter((d) => reason.includes(d)), `defects the ${op}'s reason names: ${reason}`).toEqual([]);
      expect(receiptOf(run)['boolean.disagreed'], `the ${op}'s receipt holds the points that disagreed`).toBeGreaterThan(0);
      expect(namesOp(reason, 0, op), `the reason names ops[0] and ${op}: ${reason}`).toBe(true);
      expect(pointsIn(reason).filter(DISAGREE[op]), `a point the reason names lies where the base cube and its ${op} differ: ${reason}`).not.toEqual([]);
    }
  }, TIMEOUT);
});
