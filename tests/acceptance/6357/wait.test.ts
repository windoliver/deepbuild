import { expect, test } from 'vitest';
import { failureOf } from '../29/h-d.ts';
import { attemptStarted, CRITERION, MIN, must, newestCovered, PLANTS, refusalsOf, SECOND, seconds, SteppedRun, timesIn, UNCOVERED, waitAfter, waitUntil } from './helpers.ts';

const THREE = 'work through #100, #101 and #102 with Claude Code, one at a time';
const ISSUES = [100, 101, 102];

async function judgeTenMinutes(plant?: string): Promise<void> {
  const run = await SteppedRun.open({ issues: ISSUES.length, scope: THREE, versions: { 'claude-code': UNCOVERED }, ...(plant ? { plant } : {}) });
  const end = (await run.now()) + 10 * MIN;
  await run.approve();
  while ((await run.now()) < end) await run.stepToNextForgeRead(30 * SECOND);
  const calls = run.versionCalls('claude-code').length;
  const refusals = refusalsOf(await run.w.events());
  must(calls <= 7, `${calls} \`--version\` calls in ten minutes on the hub's clock, more than 7, with ${refusals.length} start.refused events for ${ISSUES.length} ready issues`);
  must(refusals.length === 1 && refusals[0]!.data.agent === 'claude-code', `one start.refused event for claude-code, not ${refusals.length}: ${refusals.map((e) => `#${e.data.issue} ${e.data.agent}`).join(', ')}`);
  const rows = await run.rowTexts();
  const now = await run.now();
  for (const issue of ISSUES) {
    const row = rows.get(issue) ?? 'no row';
    must(row.includes(UNCOVERED), `#${issue}'s row names the version ${UNCOVERED}: ${row}`);
    must(timesIn(row, now).some((at) => at > now - 2 * MIN && at <= now + 6 * MIN), `#${issue}'s row names the next try, a time at most 5 minutes after the last one (the hub's clock reads ${new Date(now).toISOString()}): ${row}`);
  }
}

test(CRITERION[1], async () => {
  await judgeTenMinutes();
  const failure = await failureOf(() => judgeTenMinutes(PLANTS.noWait));
  expect(Number(/^(\d+) `--version` calls/.exec(failure ?? '')?.[1]), `the planted run ${PLANTS.noWait} fails, naming its count: ${failure}`).toBeGreaterThan(7);
}, 90 * MIN);

test(CRITERION[2], async () => {
  const run = await SteppedRun.open({ issues: 2, scope: 'work through #100 and #101 with Claude Code, one at a time', versions: { 'claude-code': UNCOVERED }, plan: { 100: { launches: ['hang', 'gated'] }, 101: { launches: ['gated'] } } });
  await run.approve();
  await run.triesOneByOne('claude-code', 5);
  run.setVersion('claude-code', newestCovered('claude-code'));
  await run.stepToNextForgeRead(MIN);
  const refused = run.versionCalls('claude-code').filter((c) => c.version === UNCOVERED);
  const wait = waitAfter(refused.length);
  await run.step(wait);

  const start = await waitUntil(async () => (await run.w.events()).find((e) => e.kind === 'start.started'), 10 * MIN);
  must(start !== undefined, `#100 never started once claude-code was back on ${newestCovered('claude-code')}`);
  must(start.data.issue === 100, `the first issue starts first, not #${start.data.issue}`);
  const waited = start.ts - run.onHubClock(refused.at(-1)!.at);
  must(waited >= wait / 2, `#100 started ${seconds(waited)} after refusal ${refused.length}, before its next try, ${seconds(wait)} after it`);
  const attempt = await waitUntil(async () => attemptStarted(await run.w.events(), 100), 2 * MIN);
  must(attempt?.attempt === 1, `#100 starts as attempt 1: ${JSON.stringify(attempt)}`);

  const hanging = await waitUntil(() => run.w.on(100).find((l) => l.hanging), 10 * MIN);
  if (!hanging) throw Error("BLOCKED: #100's played agent never reached the middle of its turn");
  run.setVersion('claude-code', UNCOVERED);
  const before = run.versionCalls('claude-code').length;
  run.w.kill(hanging);
  await run.tries('claude-code', before + 1, 10 * MIN);
  await run.step(10 * SECOND);
  await run.tries('claude-code', before + 2, 2 * MIN);
  const [first, second] = run.versionCalls('claude-code').slice(before).map((c) => run.onHubClock(c.at));
  const again = second! - first!;
  must(again >= 5 * SECOND && again <= 2 * MIN, `after a start that went through, the next refusal waits 10 s again, not ${seconds(again)}`);
}, 90 * MIN);
