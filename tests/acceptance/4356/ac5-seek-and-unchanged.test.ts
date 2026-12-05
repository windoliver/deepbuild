import { describe, expect, it } from 'vitest';
import {
  AC, PER_STEP, RIG_JOINTS, TIMEOUT, bakeCall, bakedOrWhy, jointVelocityOutputs, physics, physicsLines, prebuild, rigWorld, rollingWorld,
  sha256, stepAt, withStore, type JsonObject, type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[5];
const SEEK = stepAt(1);
const SPAN = stepAt(2);
const CHECKPOINT_EVERY = 119;

const MERGE_BASE = {
  rig: {
    lastStepHash: '20ee07e28b8b61c7',
    stepHashes: '96fed92282c3120d943e0879880d54d6fdbd80c569da1f1f5b3ead6b8a455f53',
    bakeBytes: '9a48bf5de04229e3004af32efc24278764a749e4a4cd84323d295efe8e8c41b9',
  },
  rolling: {
    lastStepHash: 'f1c3496533be0dc6',
    stepHashes: '8c6ca466d1810497e9419d85e61619a7759544ac0ae0eee9aea4746cd9fe78fe',
    bakeBytes: '1e17a310487d903b92d198347cb0f73b77d4e6654e90b9ffa9212cf52c95c4e2',
  },
} as const;

const seekWorld = (): JsonObject => rigWorld(
  { ...jointVelocityOutputs(), disc_spin: { from: 'disc', read: 'angular_velocity' } },
  { checkpoint: { every: CHECKPOINT_EVERY } },
);
const oldReadWorlds = (): Record<keyof typeof MERGE_BASE, JsonObject> => ({
  rig: rigWorld({
    ...Object.fromEntries(Object.values(RIG_JOINTS).map((j) => [`${j}_at`, { from: j, read: 'joint_coordinate', crossings: [45] }])),
    disc_v: { from: 'disc', read: 'velocity' },
  }),
  rolling: rollingWorld({ v: { from: 'ball', read: 'velocity' }, s: { expr: 'length(v)', reads: { v: { from: 'ball', read: 'velocity' } } } }),
});

function seekFailures(planted?: Planted): string[] {
  return withStore((store) => {
    const w = seekWorld();
    const [played, sought] = physics([
      bakeCall(w, SPAN, { store }),
      { call: 'seek', world: w, steps: SPAN, store, frame_rate: PER_STEP, frame: SEEK, read: [] },
    ], planted);
    const why = bakedOrWhy(played);
    if (why) return [`played: ${why}`];
    if (sought?.['ok'] !== true) return [`the seek to 1 s doesn't answer: ${JSON.stringify(sought).slice(0, 600)}`];
    const out: string[] = [];
    const from = sought['from'];
    if (!(typeof from === 'number' && from > 0 && from < SEEK)) out.push(`the seek to 1 s restored step ${JSON.stringify(from)}, not a checkpoint between step 0 and step ${SEEK}`);
    const hashes = played!['step_hashes'] as string[];
    const soughtHashes = sought['step_hashes'];
    const last = Array.isArray(soughtHashes) ? soughtHashes.at(-1) : undefined;
    if (last !== hashes[SEEK]) out.push(`step hash at 1 s: the seek gives ${JSON.stringify(last)}, playing gives ${JSON.stringify(hashes[SEEK])}`);
    const series = (played!['outputs'] as JsonObject)['series'] as JsonObject;
    const drawn = (sought['outputs'] ?? {}) as JsonObject;
    for (const id of Object.keys(w['outputs'] as JsonObject).sort()) {
      const playedSample = JSON.stringify((series[id] as unknown[] | undefined)?.[SEEK]);
      const soughtSample = JSON.stringify(drawn[id]);
      if (playedSample !== soughtSample) out.push(`${id} at 1 s: the seek gives ${soughtSample}, playing gives ${playedSample}`);
    }
    return out;
  });
}

function unchangedFailures(planted?: Planted): string[] {
  return Object.entries(oldReadWorlds()).flatMap(([name, w]) => {
    const { lines, replies } = physicsLines([bakeCall(w, SPAN, { checkpoints: true })], planted);
    const why = bakedOrWhy(replies[0]);
    if (why) return [`${name}: ${why}`];
    const hashes = replies[0]!['step_hashes'] as string[];
    const want = MERGE_BASE[name as keyof typeof MERGE_BASE];
    const got = { lastStepHash: hashes.at(-1), stepHashes: sha256(hashes.join('\n')), bakeBytes: sha256(lines[0]!) };
    return (Object.keys(want) as (keyof typeof want)[]).flatMap((k) => (got[k] === want[k] ? [] : [`${name}: ${k} is ${got[k]}, not ${want[k]} as on the merge base`]));
  });
}

describe(`${ID} a seek equals playing, and worlds without the new reads keep the merge base's hashes and bytes`, () => {
  it(`${ID} a seek to 1 s of a world reading angular_velocity and joint_velocity matches playing to 1 s by every output sample and the step hash`, () => {
    const failures = seekFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} worlds that use neither angular_velocity nor joint_velocity give the merge base's step hashes and bake bytes`, () => {
    const failures = unchangedFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: joint_velocity_from_last_step) a backend reading joint_velocity from a previous coordinate kept outside the checkpoint fails the seek`, () => {
    const failures = seekFailures('joint_velocity_from_last_step');
    expect(failures.some((f) => f.includes('_speed at 1 s: the seek gives')), failures.join('\n')).toBe(true);
  }, TIMEOUT);

  it(`${ID} (planted: step_hash_holds_joint_velocity) a backend hashing each joint's velocity into the step hash fails the merge-base hashes`, () => {
    const failures = unchangedFailures('step_hash_holds_joint_velocity');
    expect(failures.some((f) => f.startsWith('rig: lastStepHash is')), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
