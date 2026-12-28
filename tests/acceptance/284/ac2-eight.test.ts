import { describe, expect, it } from 'vitest';
import {
  AC, CROWD, CROWD_CAMERA, TIMEOUT, asFile, crowdAt, frameOf, logicItem, none, poseWrite, posed, readAll, refusal, requireMetal, sceneDoc, storedAt, tableProgram,
  useBin, useDir, view3d, worldOf, worldPaths, writeDoc, type JsonObject, type Planted, type Reading, type Table,
} from './helpers.ts';
import { BONES, WALK_ROWS, characterGlb, fk, matrixGap, walkPose } from './rig.ts';

const SAMPLED = [0, 5, 10, 15, 20];
const LAST = SAMPLED.at(-1)!;
const FROM = CROWD.map((_, c) => c * BONES.length);
const crowdTable = (): Table => ({
  name: 'crowd', slices: CROWD.length, rows: Array.from({ length: WALK_ROWS }, (_, r) => walkPose(r)),
  schedule: Array.from({ length: LAST + 1 }, (_, k) => CROWD.map((_, c) => (k + 7 * c) % WALK_ROWS)),
});

function sliceFailures(r: Reading, t: Table, what: string): string[] {
  const out = refusal(r, what);
  for (const k of SAMPLED) {
    const f = frameOf(r, k, what);
    if (typeof f === 'string') { out.push(f); continue; }
    CROWD.forEach((id, c) => {
      const want = fk(storedAt(t, k, c), crowdAt(c));
      for (const b of BONES) {
        const gap = matrixGap(worldOf(f, id, b), want.get(b)!);
        if (!(gap <= 1e-5)) out.push(`${what}: ${id}#${b} at step ${k} is ${gap === Infinity ? 'not 16 numbers' : `${gap.toExponential(2)} off`} its own slice, elements ${FROM[c]} to ${FROM[c]! + BONES.length - 1}`);
      }
    });
  }
  return out;
}

describe(`${AC[2]} eight characters reading one array of 8 × 87 quats`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const run = (planted?: Planted): { reading: Reading; table: Table } => {
    const out = dir();
    const table = crowdTable();
    const program = tableProgram(table);
    const rig = asFile(out, characterGlb());
    const prog = asFile(out, program.bytes);
    const characters: Record<string, JsonObject> = Object.fromEntries(CROWD.map((id, c) => [id, posed(rig.sha, 'crowd.pose', FROM[c]!, crowdAt(c))]));
    const doc = writeDoc(out, sceneDoc({
      id: 'crowd-284', title: 'Eight characters reading one array', fps: 60, span: '3s', rig: rig.sha, camera: CROWD_CAMERA,
      items: { crowd: logicItem(program, 60, poseWrite(CROWD.length * BONES.length)), ...characters },
    }));
    const [reading] = readAll(gpu(), out, [view3d({ doc, files: [rig, prog], fps: 60, frames: LAST + 1, evaluate: worldPaths(CROWD) })], planted);
    return { reading: reading!, table };
  };

  it(`${AC[2]} with from at 0, 87 and on to 609 each character matches its own slice`, () => {
    requireMetal();
    expect(FROM, 'the fixture: from runs 0, 87, … 609').toEqual([0, 87, 174, 261, 348, 435, 522, 609]);
    const { reading, table } = run();
    none(sliceFailures(reading, table, 'the eight'), 'each character against its own slice');
  }, TIMEOUT);

  it(`${AC[2]} a planted from that is off by one fails, naming the character and the bone`, () => {
    requireMetal();
    const { reading, table } = run('pose_from_off_by_one');
    const failures = sliceFailures(reading, table, 'pose_from_off_by_one');
    expect(failures.length, 'pose_from_off_by_one fails the criterion\'s check').toBeGreaterThan(0);
    expect(failures[0], `pose_from_off_by_one: the first failure names a character and a bone; the failures:\n  ${failures.slice(0, 12).join('\n  ')}`).toMatch(/\bc[0-7]#[a-z0-9_]+ at step \d+/);
  }, TIMEOUT);
});
