import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CommandRun } from '../../../packages/checks-command/src/index.ts';
import type { Verdict } from '../../../packages/verdicts/src/index.ts';
import { build, caught, endOf, ID, none, noReport, openWorld, reasonsOf, runFixture, sendBackOf, short, signalCause, tempDir, verdictOf, withReports, type Extra, type World } from './helpers.ts';

let w: World;
beforeAll(async () => { w = await openWorld(); });
afterAll(async () => { await w?.close(); });

const CHECK = 'null-deref';
const RUNNER = './crash here';
const NOT_FOUND = 'crash report not found';

function sendBackProblems(run: CommandRun, v: Verdict): string[] {
  const c = signalCause(run);
  if (!c?.report) return [c ? `${run.run} kept no report` : noReport(run)];
  const back = sendBackOf(v, CHECK);
  if (back === undefined) return [`${run.run}: the verdict ${v.outcome} sends nothing back for ${CHECK}: ${reasonsOf(v)}`];
  const problems: string[] = [];
  for (const want of ['SIGSEGV', 'crash_here', `ev:${c.report.sha256}`]) if (!back.includes(want)) problems.push(`the send-back doesn't hold ${want}: ${short(back)}`);
  if (back.length >= 1500) problems.push(`the send-back is ${back.length} characters, not under 1,500`);
  return problems;
}

function missingProblems(run: CommandRun, v: Verdict): string[] {
  const problems: string[] = [];
  if (v.outcome !== 'FAIL') problems.push(`${run.run} reads ${v.outcome}, not FAIL from its exit ${JSON.stringify(run.exit)}`);
  if (!run.evidence.some((e) => e.includes(NOT_FOUND))) problems.push(`${run.run}: its evidence doesn't read "${NOT_FOUND}": ${short(run.evidence)}`);
  const back = sendBackOf(v, CHECK);
  if (!back?.includes(NOT_FOUND)) problems.push(`${run.run}: its send-back doesn't read "${NOT_FOUND}": ${back ?? 'none'}`);
  return problems;
}

async function withoutReport(extra: Extra = {}): Promise<{ run: CommandRun; v: Verdict }> {
  const run = await withReports(tempDir('empty'), () => runFixture(w, build('debug'), 'here', extra));
  return { run, v: verdictOf(CHECK, RUNNER, run) };
}

describe(`${ID.ac5} the send-back carries the signal, the top project frame and the report's handle`, () => {
  it(`${ID.ac5} the send-back holds SIGSEGV, crash_here and the handle in under 1,500 characters`, async () => {
    const run = await runFixture(w, build('debug'), 'here');
    const v = verdictOf(CHECK, RUNNER, run);
    console.log(`PROOF ${ID.ac5} ${endOf(run)}; verdict ${v.outcome}; send-back ${sendBackOf(v, CHECK) ?? 'none'}`);
    expect(v.outcome, reasonsOf(v)).toBe('FAIL');
    none(sendBackProblems(run, v), 'the send-back holds the signal, the top project frame and the handle');
  }, 120_000);

  it(`${ID.ac5} a crash with no report reads "crash report not found" and is FAIL from its exit; a path that reads it as PASS or as nothing fails`, async () => {
    const right = await withoutReport();
    console.log(`PROOF ${ID.ac5} no report: ${endOf(right.run)}; verdict ${right.v.outcome}; send-back ${sendBackOf(right.v, CHECK) ?? 'none'}`);
    none(missingProblems(right.run, right.v), 'a crash with no report reads "crash report not found", FAIL from its exit');
    for (const plant of ['missing-report-passes', 'missing-report-unsaid'] as const) {
      const planted = await withoutReport({ plant });
      const problems = missingProblems(planted.run, planted.v);
      console.log(`PROOF ${ID.ac5} ${plant}: ${problems.join('; ')}`);
      caught(problems, plant === 'missing-report-passes' ? /reads PASS/ : /doesn't read "crash report not found"/, `the planted ${plant} fails`);
    }
  }, 180_000);
});
