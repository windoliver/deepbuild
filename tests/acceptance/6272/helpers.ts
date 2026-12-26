import { spawnSync } from 'node:child_process';
import { cpus, loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { envPlantsBin } from '../927-redraft-5297/env-plants.ts';
import { builtOf, errorsOf, hullsOf, type Hulls, type JsonObject } from '../927/helpers.ts';
import { BODY } from './bodies.ts';

export const AC = {
  1: 'AC1 #6272.f0d2bd41',
  2: 'AC2 #6272.06c7e3f9',
  3: 'AC3 #6272.a6f8c2b7',
  4: 'AC4 #6272.4d2f33de',
  5: 'AC5 #6272.f3a5b618',
} as const;
export const TIMEOUT = 600_000;
const HULL_REFUSED = 'physics.hull_refused';
const CPU_LIMIT_SECONDS = 40;
const ANSWER = fileURLToPath(new URL('./answer.mjs', import.meta.url));

export interface Answer { reply?: JsonObject; trap?: string; cpuSeconds: number }
export function shipped(call: JsonObject): Answer {
  const run = spawnSync('/bin/sh', ['-c', `ulimit -t ${CPU_LIMIT_SECONDS}; exec "$0" "$1"`, process.execPath, ANSWER], { input: JSON.stringify(call), encoding: 'utf8', maxBuffer: 2 ** 31 });
  if (run.signal !== null) return { cpuSeconds: CPU_LIMIT_SECONDS };
  expect(run.status, `the shipped module's process exits 0: ${run.stderr.slice(-1500)}`).toBe(0);
  return JSON.parse(run.stdout) as Answer;
}
export function shippedReply(call: JsonObject): JsonObject {
  const { reply, trap } = shipped(call);
  expect(trap, `the shipped module answers ${String(call['call'])} without a trap`).toBeUndefined();
  expect(reply, `the shipped module answers ${String(call['call'])} before ${CPU_LIMIT_SECONDS} s of CPU time stop its process`).toBeDefined();
  return reply!;
}

export type Plant = 'hull_dropped_quietly' | 'decompose_thread_order';
export function deepPhysics(calls: JsonObject[], plant?: Plant): JsonObject[] {
  const { DEEP_927_PLANT: _, ...env } = process.env;
  const run = spawnSync(envPlantsBin(), [], { env: plant ? { ...env, DEEP_927_PLANT: plant } : env, input: calls.map((c) => `${JSON.stringify(c)}\n`).join(''), encoding: 'utf8', maxBuffer: 2 ** 31 });
  expect(run.status, `deep-physics exits 0: ${run.stderr.slice(-1500)}`).toBe(0);
  return run.stdout.trimEnd().split('\n').map((line) => JSON.parse(line) as JsonObject);
}

export function hullsIn(reply: JsonObject | undefined, most: number, shape = BODY): Hulls {
  const hulls = hullsOf(builtOf(reply, shape).shapes[shape] ?? {}, shape);
  expect(hulls.children.length, 'at least one hull').toBeGreaterThan(0);
  expect(hulls.children.length, `at most ${most} hulls`).toBeLessThanOrEqual(most);
  return hulls;
}

export const hullRefusals = (reply: JsonObject | undefined, name: string): JsonObject[] =>
  errorsOf(reply, 'check').map((e) => e.raw).filter((raw) => raw['code'] === HULL_REFUSED && new RegExp(`\\b${name}\\b`).test(String(raw['what'])));

type Status = 'PASS' | 'FAIL' | 'INCONCLUSIVE';
const judged = (cpuSeconds: number, budget: number, load: number): Status => {
  if (cpuSeconds <= budget) return 'PASS';
  return load >= cpus().length ? 'INCONCLUSIVE' : 'FAIL';
};
export function withinBudget({ cpuSeconds }: Answer, budget: number): void {
  const load = loadavg()[0]!;
  const status = judged(cpuSeconds, budget, load);
  const reading = `${cpuSeconds.toFixed(2)} s of CPU time against ${budget} s, at a load of ${load.toFixed(0)} on ${cpus().length} cores`;
  if (status === 'INCONCLUSIVE') throw Error(`INCONCLUSIVE: ${reading}; this is not a pass`);
  expect(status, reading).toBe('PASS');
}
