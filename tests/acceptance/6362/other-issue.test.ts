import { rmSync } from 'node:fs';
import { test } from 'vitest';
import { mustFail } from '../1332/helpers.ts';
import { attemptStarted, CRITERION, hanging, MIN, must, mustBeDead, openRun, PLANTS, tilde, waitUntil, type Ev } from './helpers.ts';

const SEVEN = 100;
const EIGHT = 101;

const handled = (events: readonly Ev[], after: number): Ev | undefined => events.find((e) => e.log_pos > after
  && ((e.kind === 'work.attempt' && e.data.step === 'started' && e.data.issue === SEVEN && e.data.attempt === 2) || (e.kind === 'start.refused' && e.data.issue === SEVEN)));

async function judgeSamePass(plant?: string): Promise<void> {
  const { w } = await openRun({ issues: 2, scope: `work through #${SEVEN} and #${EIGHT} with Claude Code, two at a time`, plan: { [SEVEN]: { launches: ['hang', 'gated'] }, [EIGHT]: { launches: ['hang', 'gated'] } }, ...(plant ? { plant } : {}) });
  const seven = await hanging(w, SEVEN);
  const eight = await hanging(w, EIGHT);
  const mark = Math.max(0, ...(await w.events()).map((e) => e.log_pos));
  process.kill(w.hub.pid, 'SIGSTOP');
  try {
    rmSync(seven.cwd, { recursive: true, force: true });
    w.kill(seven);
    w.kill(eight);
    await mustBeDead(seven.pid);
    await mustBeDead(eight.pid);
  } finally {
    process.kill(w.hub.pid, 'SIGCONT');
  }
  let events: Ev[] = [];
  await waitUntil(async () => attemptStarted(events = await w.events(), EIGHT, 2), 5 * MIN, 1000);
  const start = attemptStarted(events, EIGHT, 2);
  must(start !== undefined, `#${EIGHT} never started again in 5 minutes while #${SEVEN}'s folder ${tilde(w, seven.cwd)} was gone; the hub's stderr: ${tilde(w, w.hub.stderr().slice(-400))}`);
  const seen = handled(events, mark);
  must(seen !== undefined, `the pass #${EIGHT} started in never tried #${SEVEN}'s next attempt: no attempt 2 and no refused start of #${SEVEN} after both were killed`);
  const [from, to] = [Math.min(seen.log_pos, start.log_pos), Math.max(seen.log_pos, start.log_pos)];
  const between = events.filter((e) => e.kind === 'work.state' && e.log_pos > from && e.log_pos < to);
  must(between.length === 0, `#${EIGHT} starts in the same pass as #${SEVEN}'s next start: ${between.length} pass rows were recorded between #${SEVEN}'s ${seen.kind} at ${seen.log_pos} and #${EIGHT}'s start at ${start.log_pos}`);
}

test(CRITERION[6], async () => {
  await judgeSamePass();
  await mustFail(`the planted pass ${PLANTS.endsPass}`, () => judgeSamePass(PLANTS.endsPass), [`#${EIGHT} never started`]);
}, 60 * MIN);
