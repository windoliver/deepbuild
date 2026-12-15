import type { JsonObject } from '../190/helpers.ts';
import { behave, linkOf, moduleOf, offsets, piece } from '../1805/helpers.ts';
import { ANSWER, STATE_AT, treeProgram, treeWrites, type Writes } from '../1805/programs.ts';
import { shapesBytes, type Box, type V3 } from '../1805/sight.ts';
import { AIM_FLAG, FIRE_LEAF, IDLE_LEAF, LIVE_FLAG, aimTree, reachTree } from './shapes.ts';

export const ITEM = 'guard';
export const REACH_AGENTS = 2;
export const REACH_STEPS = 300;

export function reachPiece(withDeadGuard: boolean): JsonObject {
  const tree = reachTree(withDeadGuard);
  const writes = treeWrites(REACH_AGENTS);
  const answers = Array<number>(32).fill(ANSWER.running);
  for (const id of [0, 1, 2]) answers[id] = ANSWER.hashed;
  const program = treeProgram({ agents: REACH_AGENTS, rate: 60, treeLength: tree.bytes.length, events: [], hashedFlags: 1 << LIVE_FLAG, answers }, moduleOf('tree'), offsets(writes));
  return piece({
    [ITEM]: { program, writes, links: [linkOf('tree')], assets: [tree.bytes], extra: { behave: { trees: [{ asset: 0, state: STATE_AT }] } } },
  }, behave().assets);
}

export const SHOOTERS = 3;
export const BLINDED = 2;
export const AIM_STEP = 30;
export const AIM_STEPS = 60;
export const SIGHT = { radius: 10, lose_radius: 12, half_angle: 45 };
export const shooterAt = (a: number): V3 => [0, 1, 20 * a];
export const markAt = (a: number): V3 => [6, 1, 20 * a];
export const SCREEN: Box = { id: 'screen', half: [0.2, 2, 1.5], pos: [3, 2, 20 * BLINDED], rot: [0, 0, 0, 1] };

const vec3s = (vs: V3[]): Buffer => { const b = Buffer.alloc(24 * vs.length); vs.forEach((v, i) => v.forEach((x, j) => b.writeDoubleLE(x, 24 * i + 8 * j))); return b; };
const ints = (xs: number[]): Buffer => { const b = Buffer.alloc(4 * xs.length); xs.forEach((x, i) => b.writeInt32LE(x, 4 * i)); return b; };

export function aimPiece(): JsonObject {
  const tree = aimTree();
  const agents = Array.from({ length: SHOOTERS }, (_, a) => a);
  const extra: Writes = {
    agents: { type: 'vec3', count: SHOOTERS }, facing: { type: 'vec3', count: SHOOTERS },
    targets: { type: 'vec3', count: SHOOTERS }, target: { type: 'i32', count: SHOOTERS },
  };
  const writes = treeWrites(SHOOTERS, extra);
  const answers = Array<number>(32).fill(ANSWER.running);
  answers[IDLE_LEAF] = ANSWER.failure;
  answers[FIRE_LEAF] = ANSWER.running;
  const constants = {
    agents: vec3s(agents.map(shooterAt)), facing: vec3s(agents.map((): V3 => [1, 0, 0])),
    targets: vec3s(agents.map(markAt)), target: ints(agents),
  };
  const program = treeProgram({
    agents: SHOOTERS, rate: 60, treeLength: tree.bytes.length, events: [{ step: AIM_STEP, flag: AIM_FLAG, value: 1 }], hashedFlags: 0, answers, constants,
  }, moduleOf('tree'), offsets(writes));
  return piece({
    [ITEM]: {
      program, writes, links: [linkOf('tree')], assets: [tree.bytes, shapesBytes([SCREEN])],
      extra: {
        behave: {
          trees: [{ asset: 0, state: STATE_AT }],
          sense: { shapes: 1, agents: 'agents', facing: 'facing', targets: 'targets', sight: SIGHT, max_age: 180 },
          chosen: { leaf: 'leaf', target: 'target' },
        },
      },
    },
  }, behave().assets);
}
