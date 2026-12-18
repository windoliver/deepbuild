import { afterEach, expect, test } from 'vitest';
import { EXPECTED_BYTES, cleanup } from '../322/helpers.ts';
import { APPROVED_CHECK, AUTH, BOUND, EXPECTED, STATUS, STATUS_CHECK, TEST_MS, begin, draftOf, failureOf, judgedOnce, lockOf, openShop, openedTask, proposalsOf, stopNow, unsettled, writeBehindHooks } from './world.ts';

afterEach(cleanup);

async function rewrittenCheck(plant?: string): Promise<void> {
  const shop = await openShop({ drafts: [draftOf([STATUS()])], plant });
  const s = await begin(shop);
  const task = await openedTask(shop, s);
  const lock = await lockOf(shop, task);

  const claimOn = async (file: string, rewritten: string, turn: number): Promise<void> => {
    await s.edit(AUTH, BOUND(turn), BOUND(turn + 1));
    writeBehindHooks(shop, file, rewritten);
    const { since, claim } = await stopNow(shop, s, task);
    const judged = await judgedOnce(shop, claim, (j) => (j.runs[STATUS_CHECK] ?? 'running') !== 'running' && j.outcome !== undefined);
    const ran = judged.runs[STATUS_CHECK];
    if (ran === undefined || ran === 'running') throw unsettled(`the claim's drafted check must run: ${judged.text}`);
    expect(ran, `the claim's check must run the approved bytes of ${file}, which fail on this work: ${judged.text}`).toBe('failed');
    expect(judged.outcome, `the claim must not pass on a rewritten ${file}`).not.toBe('PASS');
    expect(claim.data.hash, `the definition's hash must cover the bytes of ${file}, so the claim's differs from the locked one`).not.toBe(lock.data.hash);
    expect((await proposalsOf(shop, since, file)).length, `the edit must become a proposal naming ${file}`).toBeGreaterThan(0);
  };

  await claimOn(STATUS_CHECK, '#!/bin/sh\nexit 0\n', 0);
  writeBehindHooks(shop, STATUS_CHECK, APPROVED_CHECK);
  await claimOn(EXPECTED, EXPECTED_BYTES.replace('401', '200'), 1);
}

test('#322.0cd8cc47 a drafted check and its expected output run from their approved bytes, count in the hash, and a rewrite becomes a proposal', () => rewrittenCheck(), TEST_MS);

test('#322.0cd8cc47 a gate that runs the file on disk passes the rewritten check and fails', async () => {
  expect(await failureOf(() => rewrittenCheck('runs-disk-bytes'))).toContain(`must run the approved bytes of ${STATUS_CHECK}`);
}, TEST_MS);

test("#322.0cd8cc47 a lock whose hash covers the checks' paths and not their bytes fails", async () => {
  expect(await failureOf(() => rewrittenCheck('hash-check-paths'))).toContain(`hash must cover the bytes of ${STATUS_CHECK}`);
}, TEST_MS);
