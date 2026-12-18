import { afterEach, expect, it } from 'vitest';
import { cleanup, decision, lastPos, lockedFor, reportWindow, settle, shown } from '../322/helpers.ts';
import { BREAK, MEND, R1_CHECK, UNIT_CASE, change, claimOnce, ended, inShop, messageOf, requirement, startWork, stop, stopForChecks, lockOf, unsettled, type Shop, type Work } from './world.ts';

afterEach(cleanup, 60_000);

const HOUR = 3_600_000;
const notLocked = async (shop: Shop, task: string): Promise<void> => {
  const locked = lockedFor(await settle(shop.hub, () => true), task);
  if (locked.length) throw Error(`BLOCKED: ${task}'s definition must wait while the account's window is at your reserve: it locked at log_pos ${locked[0]!.log_pos}`);
};

async function failsOnTheSpec(shop: Shop, resets: number): Promise<Work> {
  await reportWindow(shop.hub, 95, resets);
  const { s, task } = await startWork(shop);
  await change(shop, s, BREAK);
  const { ran, said, since } = await stopForChecks(shop, s);
  await notLocked(shop, task);
  expect(decision(ran), `at your reserve the repo spec's checks run before the definition locks, and unit's FAIL goes back at once, never held back for the lock: ${shown(ran)}`).toBe('deny');
  expect(said, 'the send-back names the unit check').toContain('unit');
  expect(said, "the send-back names the unit check's failing case").toContain(UNIT_CASE);
  const failed = await claimOnce(shop, task, since, (c) => c.outcome === 'FAIL');
  expect(failed.outcome, `the claim is FAIL on the repo spec's unit check: ${failed.text}`).toBe('FAIL');
  return { s, task };
}

it("#322.9af33c69 at your reserve a claim runs the repo spec's checks, goes back FAIL on unit, then shows BLOCKED for the plan window, and is judged against its definition once the window resets", async () => {
  await inShop({ reservePct: 10 }, async (shop) => {
    const resets = Date.now() + HOUR;
    const { s, task } = await failsOnTheSpec(shop, resets);
    await change(shop, s, MEND);
    const { ran, said, since } = await stop(shop, s);
    const waiting = await claimOnce(shop, task, since, (c) => ended(c, 'unit') && c.outcome !== undefined);
    await notLocked(shop, task);
    if (!waiting.runs.some((r) => r.check === 'unit' && r.outcome === 'passed')) throw unsettled(`the unit check must pass on the mended work: ${waiting.text}`);
    expect(waiting.verdicts.map((v) => v.data.outcome), `with unit passing and the definition waiting at your reserve, the claim is BLOCKED, never PASS: ${waiting.text}`).toEqual(waiting.verdicts.map(() => 'BLOCKED'));
    expect(waiting.reasons, 'the cause is the plan window').toMatch(/plan window/i);
    expect(said, `the stop's line shows BLOCKED: ${shown(ran)}`).toMatch(/\bBLOCKED\b/);

    const reset = await lastPos(shop.hub);
    await reportWindow(shop.hub, 0, resets + HOUR);
    const lock = await lockOf(shop, task);
    expect(lock?.log_pos, 'the definition locks once the window resets').toBeGreaterThan(reset);
    const judged = await claimOnce(shop, task, since, (c) => requirement(c, 'R1')?.outcome === 'FAIL');
    expect(requirement(judged, 'R1'), `the waiting claim is judged against the definition it locked: ${judged.text}`).toMatchObject({ outcome: 'FAIL', check: R1_CHECK });
    expect(judged.outcome, `the definition's check fails on this work, so the claim is FAIL: ${judged.text}`).toBe('FAIL');
  });
});

it('#322.9af33c69 a gate that waits for the lock before running any check holds the FAIL back and fails', async () => {
  expect(await messageOf(() => inShop({ reservePct: 10, plant: 'lock-before-any-check' }, async (shop) => { await failsOnTheSpec(shop, Date.now() + HOUR); })))
    .toMatch(/^at your reserve .*unit's FAIL goes back at once, never held back for the lock/);
});
