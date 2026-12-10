// The wrong program #1830 AC3 names under #4609: a judgeLimit that ignores idle and decides by the load. It sets aside
// the idle a call gives and hands the real judge one made from the load, the cores less the higher of each run's start
// and end. ac3-judge.test.ts lays it in a scratch checkout as scripts/benchmark.mjs, with the real module beside it as
// scripts/benchmark.real.mjs, and runs a copy of this folder's judge suite there.
import { availableParallelism } from 'node:os';
import { judgeLimit as judge } from './benchmark.real.mjs';

export * from './benchmark.real.mjs';

export function judgeLimit(input) {
  const { idle: _ignored, ...rest } = input ?? {};
  const cores = availableParallelism();
  const idle = Array.isArray(rest.loads) ? rest.loads.map((load) => Math.max(0, Math.round(1000 * (cores - Math.max(Number(load?.start), Number(load?.end)))))) : undefined;
  return judge({ ...rest, idle });
}
