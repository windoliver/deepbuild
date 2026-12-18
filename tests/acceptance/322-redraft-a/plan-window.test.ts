import { afterEach, expect, test } from 'vitest';
import { allEvents, cleanup, decision, lockedFor, reportWindow } from '../322/helpers.ts';
import { AUTH, BOUND, BROKEN, R1, TEST_MS, UNIT, UNIT_TEST_NAME, begin, draftOf, failureOf, heldReply, judgedOnce, lockOf, openShop, openedTask, stopNow } from './world.ts';

afterEach(cleanup);

const HOUR_MS = 3_600_000;

async function claimAtReserve(plant?: string): Promise<void> {
  const shop = await openShop({ drafts: [draftOf([R1()])], reservePct: 10, plant });
  await reportWindow(shop.hub, 95, Date.now() + HOUR_MS);
  const s = await begin(shop);
  const task = await openedTask(shop, s);

  await s.edit(AUTH, BOUND(0), BROKEN(0));
  const failing = await stopNow(shop, s, task);
  const sentBack = heldReply(failing.reply);
  expect(lockedFor(await allEvents(shop.hub), task), 'the definition must wait while the window is at the reserve').toEqual([]);
  expect(decision(failing.reply), `the spec's ${UNIT} check fails, so the claim must go back FAIL before the definition locks: ${sentBack}`).toBe('deny');
  expect(sentBack, `the send-back must name the spec's failing ${UNIT} case`).toContain(UNIT_TEST_NAME);

  await s.edit(AUTH, BROKEN(0), BOUND(1));
  const passing = await stopNow(shop, s, task);
  const waiting = await judgedOnce(shop, passing.claim, (j) => j.runs[UNIT] === 'passed' && j.outcome === 'BLOCKED');
  expect({ unit: waiting.runs[UNIT], outcome: waiting.outcome }, `a claim the spec passes must show BLOCKED while the definition waits, never PASS: ${waiting.text}`).toEqual({ unit: 'passed', outcome: 'BLOCKED' });
  expect(waiting.reasons, 'the BLOCKED claim must name its cause').toContain('plan window');
  expect(heldReply(passing.reply), "the stop's line must show BLOCKED").toContain('BLOCKED');

  await reportWindow(shop.hub, 0, Date.now() + 2 * HOUR_MS);
  await lockOf(shop, task);
  const judged = await judgedOnce(shop, passing.claim, (j) => j.requirements.R1 === 'FAIL');
  expect({ outcome: judged.outcome, requirements: judged.requirements }, `once the window resets and the definition locks, the claim must be judged against it: ${judged.text}`).toEqual({ outcome: 'FAIL', requirements: { R1: 'FAIL' } });
}

test("#322.9af33c69 at your reserve a claim runs the spec's checks, goes back FAIL or shows BLOCKED on the plan window, and is judged on its definition after the reset", () => claimAtReserve(), TEST_MS);

test('#322.9af33c69 a gate that waits for the lock before running any check holds the FAIL back and fails', async () => {
  expect(await failureOf(() => claimAtReserve('lock-before-any-check'))).toContain(`the spec's ${UNIT} check fails, so the claim must go back FAIL before the definition locks`);
}, TEST_MS);
