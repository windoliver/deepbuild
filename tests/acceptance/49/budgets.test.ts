import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC6, CLI, changeWith, commitOf, deep, homeNamed, inconclusiveIfOffReference, judge, load, type Load, median, mergeBaseCli, REPO, removeTemps, tempDir, writeChange } from './helpers.ts';

afterAll(removeTemps);
const FILE = 'tests/acceptance/49/budgets.test.ts';
const LIMIT_MS = 3000;
const LIMIT_BYTES = 50 * 1024 * 1024;
const RUNS = 5;

async function reportOnce(cli: string, screens: number): Promise<{ ms: number; bytes: number; failure: string | null }> {
  const home = homeNamed();
  const { change } = changeWith({ home, commit: commitOf(`budget-${Math.random()}`), verdict: 'FAIL', screens });
  const input = writeChange(tempDir(), change);
  const ran = await deep(cli, ['report', '--change', input, '--highlight'], home.home);
  const printed = /(~\/\S+\.html)/.exec(ran.stdout)?.[1];
  if (ran.code !== 0 || !printed) return { ms: ran.ms, bytes: 0, failure: `deep report exited ${ran.code}: ${(ran.stderr || ran.stdout).slice(0, 400)}` };
  return { ms: ran.ms, bytes: statSync(join(home.home, printed.slice(2))).size, failure: null };
}

describe(`${AC6} Budgets, on the reference Mac in the local preflight, compared with the merge base: deep report writes a change's file in under 3 s, under 50 MB with its video`, () => {
  it(`${AC6} the local preflight runs ${FILE} as a timed file`, () => {
    const lane = JSON.parse(readFileSync(join(REPO, 'tests/acceptance/49/lane.json'), 'utf8')) as { alone?: boolean; timed?: string[] };
    expect(lane.alone === true && (lane.timed ?? []).includes('budgets.test.ts'), 'lane.json lists budgets.test.ts as timed').toBe(true);
  });

  it(`${AC6} on the reference Mac, deep report --highlight writes a change of 12 screenshots and its video in under ${LIMIT_MS} ms over ${RUNS} runs, its file under 50 MB, compared with the merge base`, async (ctx) => {
    const loads: Load[] = [load()];
    const warm = await reportOnce(CLI, 12);
    expect(warm.failure, 'the warm-up run').toBeNull();
    const runs: { ms: number; bytes: number }[] = [];
    for (let i = 0; i < RUNS; i++) {
      const r = await reportOnce(CLI, 12);
      expect(r.failure, `run ${i + 1}`).toBeNull();
      runs.push(r);
      loads.push(load());
    }
    console.log(`${AC6} runs: ${runs.map((r) => `${r.ms.toFixed(0)} ms, ${(r.bytes / 1048576).toFixed(2)} MB`).join('; ')}`);
    expect(runs.filter((r) => r.bytes >= LIMIT_BYTES).map((r) => r.bytes), 'files at or past 50 MB').toEqual([]);
    const base = mergeBaseCli();
    const regressed: string[] = [];
    if (base.cli) {
      const theirs: number[] = [];
      for (let i = 0; i < RUNS; i++) { const r = await reportOnce(base.cli, 12); if (!r.failure) theirs.push(r.ms); }
      const [mine, them] = [median(runs.map((r) => r.ms)), median(theirs)];
      console.log(`${AC6} median ${mine.toFixed(0)} ms against ${base.label}'s ${them.toFixed(0)} ms`);
      if (theirs.length && mine > them * 1.5) regressed.push(`median ${mine.toFixed(0)} ms against ${base.label}'s ${them.toFixed(0)} ms`);
    } else console.log(`${AC6} ${base.label}: no reading to compare with`);
    const judged = judge(`${AC6} deep report`, runs.map((r) => r.ms), LIMIT_MS, 'ms');
    console.log(`${judged.verdict} ${judged.text}`);
    inconclusiveIfOffReference(ctx, loads, `readings only. ${judged.text}`);
    expect([...(judged.verdict === 'FAIL' ? [judged.text] : []), ...regressed], 'within the budget and no regression from the merge base').toEqual([]);
    if (judged.verdict === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE ${judged.text}`);
  }, 1_800_000);
});
