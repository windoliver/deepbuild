import { describe, expect, it } from 'vitest';
import {
  AC, ITEM, TIMEOUT, asFile, failsNaming, frameOf, isObject, logicItem, none, poseWrite, posed, readAll, refusal, requireMetal, sceneDoc, shown,
  storedAt, tableProgram, useBin, useDir, view3d, worldOf, worldPaths, writeDoc, type JsonObject, type JsonValue, type Planted, type Reading, type Table,
} from './helpers.ts';
import { AT_REST, AXIS, BONES, characterGlb, fk, matrixGap, quat, walkPose, type Q } from './rig.ts';

const BAD_STEP = 12;
const LONG = quat(AXIS.Z, 40).map((v) => 1.01 * v) as Q;
const BAD: Record<string, Q> = { upper_arm_l: [0, 0, 0, 0], lower_leg_r: [Number.NaN, 0, 0, 1], head: LONG };
const outTable = (): Table => ({
  name: 'unruly', slices: 1,
  rows: Array.from({ length: BAD_STEP + 2 }, (_, k) => (k === BAD_STEP ? walkPose(k).map((q, i) => BAD[BONES[i]!] ?? q) : walkPose(k))),
  schedule: Array.from({ length: BAD_STEP + 2 }, (_, k) => [k]),
});
const atRestWhereBad = (stored: Q[]): Q[] => stored.map((q, i) => (BAD[BONES[i]!] ? AT_REST : q));

const sameNumber = (got: JsonValue | undefined, want: number): boolean =>
  Number.isNaN(want) ? got === null || (typeof got === 'string' && /^nan$/i.test(got)) || (typeof got === 'number' && Number.isNaN(got)) : typeof got === 'number' && Math.abs(got - want) <= 1e-9;
const sameValue = (got: JsonValue | undefined, want: Q): boolean => Array.isArray(got) && got.length === 4 && want.every((w, k) => sameNumber(got[k], w));
const outOfRange = (f: JsonObject): JsonObject[] => (Array.isArray(f['notices']) ? f['notices'] : []).filter((n): n is JsonObject => isObject(n) && n['code'] === 'column.out_of_range');

function restFailures(r: Reading, t: Table, what: string): string[] {
  const out = refusal(r, what);
  for (const k of [BAD_STEP - 1, BAD_STEP, BAD_STEP + 1]) {
    const f = frameOf(r, k, what);
    if (typeof f === 'string') { out.push(f); continue; }
    const want = fk(k === BAD_STEP ? atRestWhereBad(storedAt(t, k)) : storedAt(t, k));
    for (const b of BONES) {
      const gap = matrixGap(worldOf(f, ITEM, b), want.get(b)!);
      const due = k === BAD_STEP && BAD[b] ? `its rest, since step ${k} wrote ${JSON.stringify(BAD[b]!.map((v) => (Number.isNaN(v) ? 'NaN' : +v.toFixed(6))))}` : 'the stored rotations';
      if (!(gap <= 1e-5)) out.push(`${what}: ${ITEM}#${b} at step ${k} is ${gap === Infinity ? 'not 16 numbers' : `${gap.toExponential(2)} off`} ${due}`);
    }
  }
  for (const f of r.frames) {
    const raised = outOfRange(f.raw);
    if (f.frame !== BAD_STEP) {
      if (raised.length) out.push(`${what}: frame ${f.frame} raises column.out_of_range though every quat it read is in range: ${shown(raised as unknown as JsonValue).slice(0, 400)}`);
      continue;
    }
    for (const [b, q] of Object.entries(BAD)) {
      const hit = raised.find((n) => n['item'] === ITEM && n['bone'] === b && n['step'] === BAD_STEP && sameValue(n['value'], q));
      if (!hit) out.push(`${what}: ${ITEM}#${b} at step ${BAD_STEP} raises no column.out_of_range naming the item ${ITEM}, the bone ${b}, the value and step ${BAD_STEP}; raised: ${shown(raised as unknown as JsonValue).slice(0, 600)}`);
    }
    const others = raised.filter((n) => !(String(n['bone']) in BAD));
    if (others.length) out.push(`${what}: step ${BAD_STEP} raises column.out_of_range on bones whose quats are in range: ${shown(others as unknown as JsonValue).slice(0, 400)}`);
  }
  return out;
}

describe(`${AC[5]} a zero quat, a NaN and a quat of length 1.01 in the pose array`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const run = (planted?: Planted): { reading: Reading; table: Table } => {
    const out = dir();
    const table = outTable();
    const program = tableProgram(table);
    const rig = asFile(out, characterGlb());
    const prog = asFile(out, program.bytes);
    const doc = writeDoc(out, sceneDoc({
      id: 'unruly-284', title: 'A walk whose step 12 writes three quats out of range', fps: 60, span: '1s', rig: rig.sha,
      items: { unruly: logicItem(program, 60, poseWrite(BONES.length)), [ITEM]: posed(rig.sha, 'unruly.pose', 0) },
    }));
    const [reading] = readAll(gpu(), out, [view3d({ doc, files: [rig, prog], fps: 60, frames: BAD_STEP + 2, evaluate: worldPaths([ITEM]) })], planted);
    return { reading: reading!, table };
  };

  it(`${AC[5]} each puts only its bone at rest and raises column.out_of_range naming the item, the bone, the value and the step`, () => {
    requireMetal();
    expect(Math.hypot(...LONG), 'the fixture: the long quat is 1.01 long').toBeCloseTo(1.01, 12);
    const { reading, table } = run();
    none(restFailures(reading, table, 'the quats out of range'), 'the three bones at rest, the rest posed, the three issues');
  }, TIMEOUT);

  it(`${AC[5]} a planted column that normalizes the 1.01 quat silently draws it and fails`, () => {
    requireMetal();
    const { reading, table } = run('pose_normalizes_long_quat');
    failsNaming(restFailures(reading, table, 'pose_normalizes_long_quat'), [`${ITEM}#head `], 'pose_normalizes_long_quat');
  }, TIMEOUT);
});
