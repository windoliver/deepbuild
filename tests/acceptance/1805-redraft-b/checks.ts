import { linkOf, moduleOf, offsets, piece } from '../1805/helpers.ts';
import { ANSWER, STATE_AT, treeProgram, treeWrites } from '../1805/programs.ts';
import { cooldown, guard, layOut, leaf, selector, sequence, wait, type Tree } from '../1805/trees.ts';
import { shapesBytes, type Box, type V3 } from '../1805/sight.ts';
import type { JsonObject } from '../190/helpers.ts';
import { behave } from '../1805/helpers.ts';

export const ITEM = 'squad';
export const REACH_STEPS = 180;
export const REACH_AGENTS = 4;
export const LIVE_FLAG = 3;
export const UNSET_FLAG = 9;
export const RUNS = 20;

export function sentryTree(withUnsetGuard: boolean): Tree {
  const branches = [cooldown(1.0, leaf(0)), guard(LIVE_FLAG, sequence(leaf(1), wait(0.2)))];
  return layOut(selector(...(withUnsetGuard ? [...branches, guard(UNSET_FLAG, leaf(2))] : branches)));
}
export const UNSET_GUARD_NODE = 3;
export const UNSET_GUARD_CHILD = 6;

export function reachPiece(withUnsetGuard: boolean): JsonObject {
  const tree = sentryTree(withUnsetGuard);
  const writes = treeWrites(REACH_AGENTS);
  const program = treeProgram({
    agents: REACH_AGENTS, rate: 60, treeLength: tree.bytes.length, events: [], hashedFlags: 1 << LIVE_FLAG,
    answers: Array<number>(32).fill(ANSWER.hashed),
  }, moduleOf('tree'), offsets(writes));
  return piece({ [ITEM]: { program, writes, links: [linkOf('tree')], assets: [tree.bytes], extra: { behave: { trees: [{ asset: 0, state: STATE_AT }] } } } }, behave().assets);
}

export const AIM_FLAG = 4;
export const FIRE_LEAF_ID = 7;
export const FIRE_NODE = 4;
export const RAISED_AT = 45;
export const AGREE_STEPS = 120;
export const SIGHT = { radius: 10, lose_radius: 12, half_angle: 45 };
export const MAX_AGE = 180;
export const SHOOTERS: { pos: V3; facing: V3; target: V3 }[] = [
  { pos: [0, 1, 0], facing: [1, 0, 0], target: [6, 1, 0] },
  { pos: [0, 1, 20], facing: [1, 0, 0], target: [6, 1, 20] },
];
export const BLIND_SHOOTER = 1;
export const WALL_BETWEEN: Box = { id: 'wall', half: [0.1, 1.5, 2.0], pos: [3, 1.5, 20], rot: [0, 0, 0, 1] };
export const POST_BELOW: Box = { id: 'post', half: [0.5, 0.5, 0.5], pos: [0, -40, 0], rot: [0, 0, 0, 1] };

export function shooterTree(): Tree {
  return layOut(selector(guard(AIM_FLAG, leaf(FIRE_LEAF_ID, true)), sequence(leaf(5), wait(0.25)), leaf(2)));
}

const vec3s = (vs: V3[]): Buffer => { const b = Buffer.alloc(24 * vs.length); vs.forEach((v, i) => v.forEach((x, j) => b.writeDoubleLE(x, 24 * i + 8 * j))); return b; };
const i32s = (xs: number[]): Buffer => { const b = Buffer.alloc(4 * xs.length); xs.forEach((x, i) => b.writeInt32LE(x, 4 * i)); return b; };

export function agreePiece(boxes: Box[]): JsonObject {
  const tree = shooterTree();
  const n = SHOOTERS.length;
  const writes = treeWrites(n, { pos: { type: 'vec3', count: n }, facing: { type: 'vec3', count: n }, targets: { type: 'vec3', count: n }, aim: { type: 'i32', count: n } });
  const answers = Array<number>(32).fill(ANSWER.running);
  answers[5] = ANSWER.success;
  const program = treeProgram({
    agents: n, rate: 60, treeLength: tree.bytes.length, events: [{ step: RAISED_AT, flag: AIM_FLAG, value: 1 }], hashedFlags: 0, answers,
    constants: { pos: vec3s(SHOOTERS.map((s) => s.pos)), facing: vec3s(SHOOTERS.map((s) => s.facing)), targets: vec3s(SHOOTERS.map((s) => s.target)), aim: i32s(SHOOTERS.map((_, i) => i)) },
  }, moduleOf('tree'), offsets(writes));
  return piece({
    [ITEM]: {
      program, writes, links: [linkOf('tree')], assets: [tree.bytes, shapesBytes(boxes)],
      extra: {
        behave: {
          trees: [{ asset: 0, state: STATE_AT }],
          sense: { shapes: 1, agents: 'pos', facing: 'facing', targets: 'targets', sight: SIGHT, max_age: MAX_AGE },
          chosen: { leaf: 'leaf', target: 'aim' },
        },
      },
    },
  }, behave().assets);
}
