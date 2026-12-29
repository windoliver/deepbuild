import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { CURRENT, judge, load, median, mergeBase, modelCalled, ours, percentile, stopHub, type Checkout } from '../83/helpers.ts';
import { ask, done, hashes, held, isListRead, machineProblem, named, QUESTION, refreshes, shownAnswer, toolCalls, twelve, worked, worldOf } from './helpers.ts';

const AC7 = 'AC7 #3471.d90bd51a';

afterAll(done, 120_000);

const LIMIT_MS = 100;
const SAMPLES = 20;
const RUNS = 5;
const HOUR_REFRESHES = 12;

interface Reading { checkout: string; ms: number[]; failures: string[]; loads: { one: number; cores: number }[] }
const shownReading = (r: Reading) => `${r.checkout}: ${r.ms.map((x) => x.toFixed(0)).join('/')} ms; ${r.failures.length} failure(s)${r.failures.length ? `: ${r.failures.join('; ').slice(0, 1500)}` : ''}; load ${r.loads.map((l) => l.one.toFixed(1)).join(' to ')} on ${r.loads[0]?.cores} cores`;

async function measure(co: Checkout, reading: boolean): Promise<Reading> {
  const w = await worldOf(twelve, { co });
  const r: Reading = { checkout: co.label, ms: [], failures: [], loads: [load()] };
  try {
    const claude = await worked(w, w.main, 'Fix the cart total (#20).');
    if (reading) await held(w, claude, w.main);
    else await ask(claude, w.main);
    for (let i = 0; i < SAMPLES; i++) {
      const a = await ask(claude, w.main);
      const entry = ours(a.fired.ran).find((x) => !x.async && x.ended !== null);
      const got = named(a.answer, w.spec);
      if (a.answer === undefined) r.failures.push(`answer ${i + 1} wasn't given at the prompt hook (${co.label})`);
      else if (reading && got.join() !== '24,22,21') r.failures.push(`answer ${i + 1} isn't the reading: it names ${hashes(got)}, not #24, #22, #21 (${co.label}): ${shownAnswer(a)}`);
      else if (!entry) r.failures.push(`answer ${i + 1}: no DeepBuild UserPromptSubmit entry ran (${co.label})`);
      else r.ms.push(entry.ended! - entry.started);
    }
    if (modelCalled(w.h, w.main, QUESTION)) r.failures.push(`"${QUESTION}" reached the model (${co.label})`);
    r.loads.push(load());
    return r;
  } finally {
    await stopHub(w.hub);
  }
}

function inconclusive(ctx: TestContext, loads: { one: number; cores: number }[], what: string): void {
  const problem = machineProblem(loads);
  if (!problem) return;
  console.log(`INCONCLUSIVE (${problem}): ${what}`);
  ctx.skip(`INCONCLUSIVE (${problem}): ${what}`);
}

describe(`${AC7} Budgets, on the reference Mac in the local preflight, compared with the merge base: the answer comes from the reading the hub holds in under 100 ms, no tool call's hook makes a forge request, and a project's reading is refreshed at most 12 times an hour`, () => {
  it(`${AC7} on a reference Mac, "what's next?" in a session whose task is closed is answered from the reading the hub holds in under 100 ms at p95, over a warm-up and 5 runs of 20 answers, and its median doesn't regress from the merge base's answer to the same question`, async (ctx) => {
    const warm = await measure(CURRENT, true);
    console.log(`${AC7} warm-up: ${shownReading(warm)}`);
    expect(warm.failures, `every answer is the reading, given at the prompt hook: ${shownReading(warm)}`).toEqual([]);
    const base = await measure(await mergeBase(), false);
    console.log(`${AC7} merge base: ${shownReading(base)}`);
    inconclusive(ctx, [...warm.loads, ...base.loads], `readings only. ${shownReading(warm)}. ${shownReading(base)}`);
    const runs: Reading[] = [];
    for (let i = 0; i < RUNS; i++) {
      const r = await measure(CURRENT, true);
      console.log(`${AC7} run ${i + 1}: ${shownReading(r)}`);
      expect(r.failures, `run ${i + 1}: every answer is the reading: ${shownReading(r)}`).toEqual([]);
      runs.push(r);
    }
    const judged = judge(`${AC7} "${QUESTION}" answered from the held reading, p95`, runs.map((r) => percentile(r.ms, 95)), LIMIT_MS, 'ms');
    console.log(`${judged.verdict} ${judged.text}`);
    const regressed: string[] = [];
    const mine = median(runs.flatMap((r) => r.ms));
    if (base.ms.length) {
      const theirs = median(base.ms);
      console.log(`${AC7} median ${mine.toFixed(1)} ms against the merge base's ${theirs.toFixed(1)} ms`);
      if (mine > theirs * 1.5 && mine - theirs > 2) regressed.push(`median ${mine.toFixed(1)} ms against the merge base's ${theirs.toFixed(1)} ms`);
    } else console.log(`${AC7} the merge base gave no answer to time: ${base.failures.join('; ').slice(0, 600)}`);
    inconclusive(ctx, runs.flatMap((r) => r.loads), `readings only. ${judged.text}`);
    expect([...(judged.verdict === 'FAIL' ? [`FAIL ${judged.text}`] : []), ...regressed.map((x) => `FAIL ${AC7} regressed: ${x}`)], 'within the budget, and no regression from the merge base').toEqual([]);
    if (judged.verdict === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE ${judged.text}`);
  }, 3_600_000);

  it(`${AC7} with the reading held, 40 tool calls' hooks make no forge request, and over the whole test, with 30 more answers, the project's reading is refreshed at most 12 times`, async () => {
    const w = await worldOf(twelve);
    const claude = await worked(w, w.main, 'Fix the cart total (#20).');
    const first = await held(w, claude, w.main);
    const got = named(first.answer, w.spec);
    expect(got, `the reading is held: "${QUESTION}" names ${hashes(got)}, not #24, #22, #21: ${shownAnswer(first)}`).toEqual([24, 22, 21]);
    const windows = await toolCalls(claude, w.main, 40);
    const lists = w.forge.requests.filter((r) => isListRead(w.spec, r)).map((r) => r.at);
    const inHooks = w.forge.requests.filter((r) => windows.some((x) => r.at >= x.start && r.at <= x.end) && !lists.some((at) => r.at >= at && r.at - at <= 3000));
    expect(inHooks.map((r) => `${r.method} ${r.path}${r.query}`), 'no tool call\'s hook made a forge request').toEqual([]);
    for (let i = 0; i < SAMPLES + 10; i++) await ask(claude, w.main);
    const read = refreshes(w.forge);
    expect(read.length, `the project's reading was refreshed ${read.length} times (its issue list read at ${read.map((at) => new Date(at).toISOString()).join(', ')}), within a test of under an hour`).toBeLessThanOrEqual(HOUR_REFRESHES);
  }, 600_000);
});
