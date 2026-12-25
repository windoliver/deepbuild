import { afterEach, expect } from 'vitest';
import { allEvents, begin, cleanup, codexHook, finished, hookShown, hubWithSetup, MINUTE, newThread, patch, SLOW_ASK, slowRepo, waitFor } from '../../../tests/acceptance/39/helpers.ts';
import { approveChecks } from './approve-checks.js';
import { it, makeHome } from './late-hub.js';

afterEach(cleanup, 60_000);

it('a Codex agent whose slow check fails the same way at two stops goes on no more: you get one question', async () => {
  const h = makeHome();
  const repo = slowRepo(h, { expected_ms: 20 * MINUTE, deadline_ms: 30_000, sleepS: 1, exit: 1 });
  const hub = await hubWithSetup(h);
  await approveChecks(h.root, h.home, repo, { parses: 'node -e 0' });
  const t = newThread(h, { cwd: repo });
  await begin(h, t, SLOW_ASK);
  await waitFor(async () => (await allEvents(hub)).some((e) => e.kind === 'definition.locked'), 60_000, 'the definition to lock');
  const stops = async (file: string) => { await patch(h, t, file, 'tax'); return codexHook(h, t, 'Stop', {}, 120_000); };
  const first = await stops('one.txt');
  expect(first.reply?.decision, `the first stop is sent back: ${hookShown(first)}`).toBe('block');
  const second = stops('two.txt');
  const asked = waitFor(async () => (await allEvents(hub)).find((e) => e.kind === 'ask.created' && String(e.data.question).includes('stalled')), 100_000, 'one question about the stalled claim');
  const sentBackAgain = second.then(async (r) => (r.reply?.decision === 'block' ? r : await asked));
  const next = await Promise.race([asked, sentBackAgain]);
  expect('ran' in next ? hookShown(next) : 'one question', 'the second stop').toBe('one question');
  expect((await allEvents(hub)).filter((e) => e.kind === 'claim.sent_back')).toHaveLength(1);
}, 300_000);

it('a Codex stop in a repo whose checks nobody approved holds nothing, and its slow check still runs and is judged', async () => {
  const h = makeHome();
  const repo = slowRepo(h, { expected_ms: 20 * MINUTE, deadline_ms: 30_000, sleepS: 1, exit: 1 });
  const hub = await hubWithSetup(h);
  const t = newThread(h, { cwd: repo });
  await begin(h, t, SLOW_ASK);
  await waitFor(async () => (await allEvents(hub)).some((e) => e.kind === 'definition.locked'), 60_000, 'the definition to lock');
  await patch(h, t, 'one.txt', 'tax');
  const stop = await codexHook(h, t, 'Stop', {}, 120_000);
  expect(stop.reply?.decision, `the stop goes through: ${hookShown(stop)}`).toBeUndefined();
  await waitFor(async () => finished(await allEvents(hub)).length > 0, 90_000, 'its slow check to run');
  await waitFor(async () => (await allEvents(hub)).some((e) => e.kind === 'verdict.made' && e.data.outcome === 'FAIL'), 60_000, 'its verdict');
}, 300_000);
