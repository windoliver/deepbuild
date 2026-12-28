import { afterAll, beforeAll, describe, it } from 'vitest';
import type { CommandRun } from '../../../packages/checks-command/src/index.ts';
import { build, caught, deadlineCause, endOf, ID, none, openWorld, runFixture, sha256, short, type World } from './helpers.ts';

let w: World;
beforeAll(async () => { w = await openWorld(); });
afterAll(async () => { await w?.close(); });

const DEADLINE_MS = 5000;

function sampleProblems(run: CommandRun): string[] {
  const c = deadlineCause(run);
  if (!c) return [`no stack sample on ${run.run}: it carries no deadline cause, only ${endOf(run)}`];
  const problems: string[] = [];
  if (!c.sample.text.trim()) problems.push(`${run.run}: the sample is empty`);
  else if (!c.sample.text.includes('stuck_here')) problems.push(`${run.run}: the sample holds no stuck_here frame: ${short(c.sample.text, 800)}`);
  if (sha256(c.sample.text) !== c.sample.sha256) problems.push(`${run.run}: sample.sha256 ${c.sample.sha256} isn't the digest of its text`);
  if (!run.evidence.some((e) => e.includes(c.sample.sha256))) problems.push(`${run.run}: its evidence doesn't name the sample ${c.sample.sha256}: ${short(run.evidence)}`);
  if (!c.busy.frames.slice(0, 3).some((f) => f.includes('stuck_here'))) problems.push(`${run.run}: the busy thread ${c.busy.thread}'s top frames are ${short(c.busy.frames.slice(0, 3))}, without stuck_here`);
  return problems;
}

describe(`${ID.ac10} a run stopped at its deadline keeps a stack sample taken before the stop`, () => {
  it(`${ID.ac10} the fixture spinning in stuck_here past a 5 s deadline keeps a sample with stuck_here in the busy thread's top frames and cause deadline; a hub that samples after the stop fails`, async () => {
    const b = build('debug');
    const run = await runFixture(w, b, 'stuck', { deadline: DEADLINE_MS });
    console.log(`PROOF ${ID.ac10} ${endOf(run)}; busy ${short(deadlineCause(run)?.busy)}; sample ${short(deadlineCause(run)?.sample.text, 1500)}`);
    none(sampleProblems(run), 'the deadline keeps a sample taken before the stop, stuck_here in the busy thread');
    const planted = await runFixture(w, b, 'stuck', { deadline: DEADLINE_MS, plant: 'stops-before-reading' });
    const problems = sampleProblems(planted);
    console.log(`PROOF ${ID.ac10} stops-before-reading: ${problems.join('; ')}`);
    caught(problems, /no stack sample|sample is empty|holds no stuck_here|without stuck_here/, 'the planted hub that samples after it stops the process fails');
  }, 120_000);
});
