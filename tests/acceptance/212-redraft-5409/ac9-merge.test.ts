import { describe, expect, it } from 'vitest';
import {
  CRITERIA, VERDICTS, bakeCall, bakedOf, benchmark, brief, budgetTaskProblems, expectNoProblems, inconclusive, logicAnswers, logicDebug, logicRelease, median, oneMinuteLoad,
  parallelOf, pieceOf, prebuild, readingsOf, titlePrefix, type Baked, type JsonObject, type Load, type Verdict,
} from '../212-redraft-3975/helpers.ts';
import type { JudgedLimit } from '../212/helpers.ts';
import { BURNS, burnWrites, programOf } from '../212/programs.ts';
import { stepOrJoinFuelAtAdr0096 } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(9);
const TEST_LIMIT_MS = 40 * 60_000;
const RUN_LIMIT_MS = 6 * 60_000;
const TASK = { id: 'logic-step-blocks', file: 'tests/acceptance/212-redraft-5409/ac9-merge.test.ts', targets: { merge_1mb_ms: 0.1, idle_work: 0 } };
const BLOCKS = 8;
const ONE_MEGABYTE = BLOCKS * BURNS.oneMegabyte.stride;
const SHORT_STEPS = 20;
const TIMED_STEPS = 200;
const READINGS = 5;
const FIELDS_ONLY_STEP_BLOCKS_ADD = ['blocks', 'order', 'wall_ns', 'merge_ns', 'merge_bytes', 'map_ns', 'sync_ns', 'synced_pages'];
const PLAIN_STEP_FUEL = stepOrJoinFuelAtAdr0096(BURNS.fourHundred.stepTurns);

interface BenchmarkReadingIdleCores {
  judgeLimit(reading: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): JudgedLimit;
  judgeMachine(machine: unknown): { status: string; reason?: string };
  fingerprint(): unknown;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
}

const slices: JsonObject = pieceOf({
  slices: { program: programOf('fill_1mb'), writes: burnWrites, budget: { fuel: 1_000_000, memory: 4 }, parallel: parallelOf(BLOCKS, [['out_at', BURNS.oneMegabyte.stride]], [], 500_000) },
});
const plain: JsonObject = pieceOf({ plain: { program: programOf('burn_400'), writes: burnWrites } });
const mergeOf = (verdict: Verdict, steps: number, bin: string): Baked => bakedOf(logicAnswers([bakeCall(slices, steps, {}, { arrays: [] })], { verdict }, RUN_LIMIT_MS, bin)[0]!, `1 MB of slices (${verdict})`);
function plainItemProblems(baked: Baked): string[] {
  const out: string[] = [];
  for (let k = 0; k < SHORT_STEPS && !out.length; k++) {
    const row = baked.rows.get(k)?.['plain'];
    if (!row || row.failed || row.fuel !== PLAIN_STEP_FUEL) out.push(`the item without parallel, step ${k}: it is charged ${brief(row?.fuel ?? null)} fuel, and its step's instructions come to ${PLAIN_STEP_FUEL} at ADR 0094, 0095 and 0096's units`);
    const carried = FIELDS_ONLY_STEP_BLOCKS_ADD.filter((field) => row?.raw[field] !== undefined && row.raw[field] !== null);
    if (carried.length) out.push(`the item without parallel, step ${k}: its record carries ${carried.join(', ')}, which only an item with parallel has`);
  }
  return out;
}

describe(`${ID} merging slices within its budget, and no work for an item without parallel, at ADR 0096's units`, () => {
  it(`${ID} under either verdict merging slices costs under 0.1 ms for 1 MB of slices, and an item without parallel gains no work per step at ADR 0096's units; judged on the reference Mac`, async () => {
    expect(ONE_MEGABYTE, 'the fixture\'s 8 slices are 1 MB together').toBe(1_000_000);
    const problems: string[] = [];
    for (const verdict of VERDICTS) {
      const baked = mergeOf(verdict, SHORT_STEPS, logicDebug());
      problems.push(...baked.traps.map((trap) => `${baked.what}: ${trap.item} trapped ${trap.kind} at step ${trap.step}`));
      if (readingsOf(baked, 'slices', 'merge_bytes', 0, SHORT_STEPS).some((bytes) => bytes !== ONE_MEGABYTE)) problems.push(`${baked.what}: a step merges ${brief(baked.rows.get(0)?.['slices']?.raw['merge_bytes'] ?? null)} bytes of slices, not ${ONE_MEGABYTE}`);
      if (readingsOf(baked, 'slices', 'merge_ns', 0, SHORT_STEPS).some((ns) => !(ns > 0))) problems.push(`${baked.what}: a step reads no time for merging its slices`);
    }
    problems.push(...plainItemProblems(bakedOf(logicAnswers([bakeCall(plain, SHORT_STEPS)])[0]!, 'the item without parallel')));
    expectNoProblems(problems, 'what the budgets time, on any machine');
    expectNoProblems(await budgetTaskProblems(TASK, CRITERIA[9]), 'the task the budget window compares with the merge base');

    const lane = (await benchmark()) as unknown as BenchmarkReadingIdleCores;
    const fingerprint = lane.fingerprint();
    const gate = lane.judgeMachine(fingerprint);
    if (gate.status !== 'PASS') inconclusive(`merging 1 MB of slices is timed only on a reference Mac at rest, on a release build that isn't made here: ${gate.reason ?? gate.status}`);
    const release = logicRelease();
    const judged = VERDICTS.map((verdict) => {
      const read = (): number => median(readingsOf(mergeOf(verdict, TIMED_STEPS, release), 'slices', 'merge_ns', 10, TIMED_STEPS)) / 1e6;
      read();
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let i = 0; i < READINGS; i++) {
        const start = oneMinuteLoad();
        const mark = lane.idleMark();
        runs.push(read());
        idle.push(lane.idleSince(mark));
        loads.push({ start, end: oneMinuteLoad() });
      }
      return { verdict, ...lane.judgeLimit({ limit: TASK.targets.merge_1mb_ms, runs, fingerprint, loads, idle }), runs, idle };
    });
    expect(judged.filter((j) => j.status === 'FAIL').map((j) => `${j.verdict}: ${brief(j.runs)} ms a step, ${brief(j.idle)} thousandths of a core idle, ${j.reason ?? ''}`), 'merging 1 MB of slices stays under 0.1 ms on the reference Mac').toEqual([]);
    const open = judged.filter((j) => j.status !== 'PASS');
    if (open.length) inconclusive(open.map((j) => `merging 1 MB of slices under ${j.verdict}: ${j.status}, ${brief(j.runs)} ms a step, ${brief(j.idle)} thousandths of a core idle, ${j.reason ?? ''}`).join('; '));
  }, TEST_LIMIT_MS);
});
