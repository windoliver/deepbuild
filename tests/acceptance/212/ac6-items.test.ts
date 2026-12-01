import { describe, it } from 'vitest';
import {
  arrayProblems, bakeCall, bakedOf, brief, expectNoProblems, expectProblemsNaming, hostProblems, logicAnswers, logicDebug, pieceOf, prebuild, sameBitsProblems, titlePrefix,
  type Baked, type Host, type Startup,
} from './helpers.ts';
import { pairInPlainArithmetic, pairWrites, programOf } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(6);
const TEST_LIMIT_MS = 10 * 60_000;
const STEPS = 120;
const ITEMS = ['ping', 'pong'] as const;
const ARRAYS = ['ping.x', 'pong.x'] as const;
const HOSTS: Host[] = [{ threads: 1, item_order: 'forward' }, { threads: 1, item_order: 'reverse' }, { threads: 2, item_order: 'concurrent' }];

const piece = pieceOf({
  ping: { program: programOf('ping'), step_rate: 60, reads: ['pong.x'], writes: pairWrites, checkpoint: { every: 10 } },
  pong: { program: programOf('pong'), step_rate: 60, reads: ['ping.x'], writes: pairWrites, checkpoint: { every: 10 } },
});
const bakes = (startup: Startup): Baked[] => logicAnswers(HOSTS.map((host) => bakeCall(piece, STEPS, host)), startup)
  .map((reply, i) => bakedOf(reply, `the pair (${startup.planted ?? 'the work'}; items ${HOSTS[i]!.item_order})`));
function firstArrayAndStepThatDiffer(left: Baked, right: Baked): string[] {
  for (let k = 0; k < STEPS; k++) {
    for (const path of ARRAYS) {
      const [a, b] = [left.arrays.get(k)?.[path], right.arrays.get(k)?.[path]];
      if (JSON.stringify(a) !== JSON.stringify(b)) return [`${right.what}: the array ${path} at step ${k} is ${brief(b ?? null)}, and ${left.what} has ${brief(a ?? null)}`];
    }
  }
  return [];
}
const threadsOf = (baked: Baked, step: number): unknown[] => ITEMS.map((id) => baked.rows.get(step)?.[id]?.raw['thread'] ?? null);

describe(`${ID} two logic items that each read the other's arrays give the same bits run concurrently and one after the other in either order`, () => {
  it(`${ID} two logic items at 60 Hz that each read the other's arrays give identical hashes and arrays run concurrently and run one after the other in either order`, () => {
    const [forward, reverse, concurrent] = bakes({}) as [Baked, Baked, Baked];
    const want = pairInPlainArithmetic(STEPS);
    const problems = [forward, reverse, concurrent].flatMap((run, i) => [
      ...hostProblems(run, { threads: HOSTS[i]!.threads!, item_order: HOSTS[i]!.item_order! }),
      ...arrayProblems(run, 'ping.x', want.ping),
      ...arrayProblems(run, 'pong.x', want.pong),
      ...run.traps.map((trap) => `${run.what}: ${trap.item} trapped ${trap.kind} at step ${trap.step}`),
    ]);
    for (const other of [reverse, concurrent]) for (const id of ITEMS) problems.push(...sameBitsProblems(forward, other, id, STEPS));
    for (let k = 0; k < STEPS; k++) {
      if (JSON.stringify(threadsOf(concurrent, k)) !== JSON.stringify([0, 1])) { problems.push(`${concurrent.what}, step ${k}: the items ran on the logic threads ${brief(threadsOf(concurrent, k))}, not one each, 0 and 1`); break; }
      if (JSON.stringify(threadsOf(forward, k)) !== JSON.stringify([0, 0])) { problems.push(`${forward.what}, step ${k}: the items ran on the logic threads ${brief(threadsOf(forward, k))}, not both on thread 0`); break; }
    }
    expectNoProblems(problems, 'the pair, each reading only what earlier steps left');
  }, TEST_LIMIT_MS);

  it(`${ID} a planted scheduler that lets the second read the first's arrays from the same step fails, naming the array and the step`, () => {
    const [forward, reverse] = bakes({ planted: 'second_item_reads_same_step' }) as [Baked, Baked, Baked];
    expectProblemsNaming(firstArrayAndStepThatDiffer(forward, reverse), ['the array ping.x', 'at step 0'], 'second_item_reads_same_step');
  }, TEST_LIMIT_MS);
});
