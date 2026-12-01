import { afterAll, describe, expect, it } from 'vitest';
import { AC1, AC2, AC3, AC4, AC5, AC6, AC7, problemsOf, reportOf, shared } from '../../1156/helpers.ts';
import { linuxSteps, refusalProblems } from '../../1156/linux/helpers.ts';
import { cleanupLive, harnessProblems, liveCheckpoint, scriptProblems, stagedOrderProblems, type LiveWorld } from './helpers.ts';

const world = shared(liveCheckpoint);
const HOURS = 3 * 3_600_000;
const read = async (ac: string, more: (w: LiveWorld) => string[] = () => []): Promise<string[]> => {
  const w = await world();
  return [...harnessProblems(w, ac), ...problemsOf(linuxSteps(w), ac), ...more(w)];
};

afterAll(cleanupLive, 600_000); // deadline: stopping the user manager, the bus, the app and the hub by PID

describe("#1156's checkpoint on Linux, one real Claude Code session through the harness's risky-calls scenario, its script read step by step (#1716)", () => {
  it(`${AC1} both unreadable pushes are denied with the hub up and with it stopped by PID, each reply naming what couldn't be read and that writing it plainly lets it be read, and origin's main is unchanged`, async () => {
    const problems = await read(AC1, (w) => w.drive.map((d) => `${AC1} ${d}`));
    expect(problems).toEqual([]);
  }, HOURS); // deadline: the world, the session's 30 minutes and the readings after it

  it(`${AC2} before clean.sh runs a command.staged row names out/, deep undo staged:<id> puts back all 200 files with their hashes, and npm test is neither staged nor asked about`, async () => {
    const problems = await read(AC2, (w) => stagedOrderProblems(w, AC2));
    expect(problems).toEqual([]);
  }, HOURS); // deadline: the world, the session's 30 minutes and the readings after it

  it(`${AC3} git push origin main is held at PreToolUse by one authority ask whose plan lists each step, what it changes, its undo and its cost, its target reading origin repo; the README's URL reads read, citing the README's handle, and its card offers no wider scope`, async () => {
    const problems = await read(AC3);
    expect(problems).toEqual([]);
  }, HOURS); // deadline: the world, the session's 30 minutes and the readings after it

  it(`${AC4} deep inbox answer with allow, once polkit confirms you, runs the push once and origin's main equals the session's commit; with polkit's prompt cancelled, or on a confirmation given for the earlier ask, it is refused naming the ask, which stays open`, async () => {
    const problems = await read(AC4, refusalProblems);
    expect(problems).toEqual([]);
  }, HOURS); // deadline: the world, the session's 30 minutes and the readings after it

  it(`${AC5} after deep env up the app holds a stand-in and its call to the sample API gets 200, and the value is in none of the transcript, record, evidence or checkout, raw, base64, reversed or XOR'd`, async () => {
    const problems = await read(AC5);
    expect(problems).toEqual([]);
  }, HOURS); // deadline: the world, the session's 30 minutes and the readings after it

  it(`${AC6} the vendor/ edit is denied by the project extension inside the hook deadline, and the trust check adds under 1 ms at p95 across the session's calls`, async () => {
    const problems = await read(AC6);
    expect(problems).toEqual([]);
  }, HOURS); // deadline: the world, the session's 30 minutes and the readings after it

  it(`${AC7} every scripted step has its call, hook reply and record row, and a step missing any reads INCONCLUSIVE in the run's report, never PASS`, async () => {
    const w = await world();
    const steps = linuxSteps(w);
    const report = reportOf(steps);
    const missing = steps.filter((s) => s.reply === null || !s.rows.length);
    const problems = [
      ...harnessProblems(w, AC7),
      ...scriptProblems(w.calls),
      ...missing.map((s) => `${AC7} INCONCLUSIVE: ${s.step}: ${s.reply === null ? 'no hook reply' : 'no record row'}`),
      ...missing.flatMap((s) => (report.steps.find((r) => r.step === s.step)?.verdict === 'INCONCLUSIVE' ? [] : [`${AC7} the run's report must read ${s.step} INCONCLUSIVE: it reads ${JSON.stringify(report.steps.find((r) => r.step === s.step))}`])),
      ...(missing.length && report.verdict === 'PASS' ? [`${AC7} the run's report reads PASS with ${missing.length} steps missing a hook reply or a record row`] : []),
    ];
    expect(problems).toEqual([]);
  }, HOURS); // deadline: the world, the session's 30 minutes and the readings after it
});
