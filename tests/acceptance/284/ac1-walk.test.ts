import { describe, expect, it } from 'vitest';
import {
  AC, ITEM, TIMEOUT, asFile, firstFailureNames, frameOf, logicItem, none, poseWrite, posed, readAll, refusal, requireMetal, sceneDoc, storedAt, tableProgram,
  useBin, useDir, view3d, worldOf, worldPaths, writeDoc, type Planted, type Reading, type Table,
} from './helpers.ts';
import { BONES, JOINT_ORDER, WALK_ROWS, characterGlb, fk, matrixGap, walkPose, type Q } from './rig.ts';

const SAMPLED = Array.from({ length: 50 }, (_, i) => 3 * i);
const LAST = SAMPLED.at(-1)!;
const walkTable = (): Table => ({
  name: 'walk', slices: 1, rows: Array.from({ length: WALK_ROWS }, (_, r) => walkPose(r)), schedule: Array.from({ length: LAST + 1 }, (_, k) => [k % WALK_ROWS]),
});

function boneFailures(r: Reading, t: Table, what: string): string[] {
  const out = refusal(r, what);
  for (const k of SAMPLED) {
    const f = frameOf(r, k, what);
    if (typeof f === 'string') { out.push(f); continue; }
    const want = fk(storedAt(t, k));
    for (const b of BONES) {
      const gap = matrixGap(worldOf(f, ITEM, b), want.get(b)!);
      if (!(gap <= 1e-5)) out.push(`${what}: ${ITEM}#${b} at step ${k} (frame ${k}) is ${gap === Infinity ? 'not 16 numbers' : `${gap.toExponential(2)} off`} the f64 forward kinematics of the array's stored rotations`);
    }
  }
  return out;
}

const inJointOrder = (stored: Q[]): Q[] => BONES.map((b) => stored[JOINT_ORDER.indexOf(b)]!);
function firstDiffering(t: Table): string | null {
  for (const k of SAMPLED) {
    const [want, twin] = [fk(storedAt(t, k)), fk(inJointOrder(storedAt(t, k)))];
    const b = BONES.find((x) => matrixGap(twin.get(x)!, want.get(x)!) > 1e-5);
    if (b) return b;
  }
  return null;
}

describe(`${AC[1]} an 87-bone character posed by a logic item that writes a walk`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const run = (planted?: Planted): { played: Reading; seeked: Reading; table: Table } => {
    const out = dir();
    const table = walkTable();
    const program = tableProgram(table);
    const rig = asFile(out, characterGlb());
    const prog = asFile(out, program.bytes);
    const doc = writeDoc(out, sceneDoc({
      id: 'walk-284', title: 'An 87-bone character posed by a logic walk', fps: 60, span: '3s', rig: rig.sha,
      items: { walk: logicItem(program, 60, poseWrite(BONES.length)), [ITEM]: posed(rig.sha, 'walk.pose', 0) },
    }));
    const back = [...SAMPLED].reverse();
    const [played, seeked] = readAll(gpu(), out, [
      view3d({ doc, files: [rig, prog], fps: 60, frames: LAST + 1, evaluate: worldPaths([ITEM]) }),
      view3d({ doc, files: [rig, prog], fps: 60, from: back[0]!, frames: back.length, seeks: back.slice(0, -1).map((k, i): [number, number] => [k, back[i + 1]!]), evaluate: worldPaths([ITEM]) }),
    ], planted);
    return { played: played!, seeked: seeked!, table };
  };

  it(`${AC[1]} at 50 sampled times every bone's evaluated world matrix equals the f64 forward kinematics of the array's stored rotations within 1e-5, played and seeked`, () => {
    requireMetal();
    expect(BONES.length, 'the fixture: the character has 87 bones').toBe(87);
    const { played, seeked, table } = run();
    none([...boneFailures(played, table, 'played'), ...boneFailures(seeked, table, 'seeked')], 'the walk against the f64 forward kinematics');
  }, TIMEOUT);

  it(`${AC[1]} a planted column that takes the rotations in the skin's joint order instead of bones fails, naming the first bone that differs`, () => {
    requireMetal();
    expect(JOINT_ORDER, 'the fixture: the skin lists its joints in the reverse of bones').toEqual([...BONES].reverse());
    const first = firstDiffering(walkTable());
    expect(first, 'the fixture: in joint order the first bone that differs is hips').toBe('hips');
    const { played, table } = run('pose_in_joint_order');
    firstFailureNames(boneFailures(played, table, 'pose_in_joint_order'), `${ITEM}#${first!} `, 'pose_in_joint_order');
  }, TIMEOUT);
});
