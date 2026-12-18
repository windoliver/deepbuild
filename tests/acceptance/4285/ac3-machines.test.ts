import { describe, expect, it } from 'vitest';
import type { Pool } from '../184/helpers.ts';
import {
  AC, ARCHES, PLATFORM_MATH, TIMEOUT, act, cannotRun, differenceText, firstDifference, inconclusive, macOnly, openHub, openPool, policyBuild, recordedPlay, rowsTaken,
  runSeed, show, train, type Obj,
} from './helpers.ts';
import { MAZE_PLAY, PATH, REWARD, SEED } from './maze.ts';

const TRAIN_STEPS = 2_000;
const TRACK_STEPS = 300;

let pool: Pool | undefined;
let recorded: Promise<{ call: Obj; steps: number; taken: (number[] | null)[] }> | undefined;
const recordedOnce = (): Promise<{ call: Obj; steps: number; taken: (number[] | null)[] }> => (recorded ??= (async () => {
  const hub = await openHub(['train'], (c) => pool!.hub(c));
  const policy = await train(hub, { play: MAZE_PLAY, reward: REWARD, steps: TRAIN_STEPS, seed: SEED });
  pool = await openPool();
  const seed = runSeed(SEED, 0);
  const reply = await recordedPlay(pool, policy.sha, seed, TRACK_STEPS);
  expect(reply['ok'], `the replica plays the policy for one recorded track: ${show(reply, 1200)}`).toBe(true);
  const steps = (reply['values'][PATH.won] as unknown[]).length;
  return { call: { call: 'act', policy: policy.bytes.toString('base64'), play: MAZE_PLAY, seed, values: reply['values'] }, steps, taken: rowsTaken(reply['entries'] as Obj[], steps) };
})());

function rowsOnEveryMachine(call: Obj, steps: number, planted: boolean): { rows: Record<string, unknown[]>; unrun: string[] } {
  const rows: Record<string, unknown[]> = {};
  const unrun: string[] = [];
  for (const arch of ARCHES) {
    const why = cannotRun(arch);
    if (why) { unrun.push(`${arch}: ${why}`); continue; }
    const answer = act(arch, policyBuild(arch, planted), call);
    expect(answer['ok'], `deep-policy act on ${arch} answers the track: ${show(answer, 800)}`).toBe(true);
    expect((answer['rows'] as unknown[]).length, `deep-policy act on ${arch} gives one row for each step's values`).toBe(steps);
    rows[arch] = (answer['rows'] as unknown[]).slice(0, steps - 1);
  }
  return { rows, unrun };
}

describe(`${AC[3]} the policy steps in pinned math, so its actions for one track are the same on every machine`, () => {
  it(`${AC[3]} the policy's rows for one recorded track are the rows its run took and the same on arm64, x86_64 under Rosetta 2 and wasm32`, async () => {
    macOnly();
    const { call, steps, taken } = await recordedOnce();
    expect(taken.some((r) => r !== null), 'the policy acted in its recorded run').toBe(true);
    const { rows, unrun } = rowsOnEveryMachine(call, steps, false);
    const d = firstDifference({ replica: taken, ...rows });
    expect(d && differenceText(d), 'the policy\'s rows are its run\'s on every machine').toBe(null);
    if (unrun.length) inconclusive(`the rows agree on ${Object.keys(rows).join(', ')}, and ${unrun.join('; ')}`);
  }, TIMEOUT);

  it(`${AC[3]} planted ${PLATFORM_MATH}: a policy step on the platform's own math gives rows that differ on one machine, so the comparison fails at the first step that differs`, async () => {
    macOnly();
    const { call, steps } = await recordedOnce();
    const { rows, unrun } = rowsOnEveryMachine(call, steps, true);
    const d = firstDifference(rows);
    if (!d && unrun.length) inconclusive(`the planted rows agree on ${Object.keys(rows).join(', ')}, and ${unrun.join('; ')}`);
    expect(d, 'the planted step\'s rows differ on one machine').not.toBe(null);
  }, TIMEOUT);
});
