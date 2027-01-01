import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { byId, cleanup, sha256, shown } from '../322/helpers.ts';
import { AUTH, BOUND, R1, R1_CHECK, TEST_MS, begin, draftOf, judgedOnce, lockOf, openShop, openedTask, proposalsOf, stopNow, unsettled } from '../322-redraft-a/world.ts';

afterEach(cleanup);

const UNRECOGNIZED_WRITE = 'npm run format';
const REWRITTEN = '#!/bin/sh\nexit 0\n';

test("#303.ec3af335 a drafted check under .deepbuild/ rewritten after the lock by a shell call the guard lets through gives the next claim another hash, runs from its approved bytes and becomes a proposal naming the file", async () => {
  const shop = await openShop({ drafts: [draftOf([R1()])] });
  const s = await begin(shop);
  const task = await openedTask(shop, s);
  const lock = await lockOf(shop, task);
  const file = join(shop.w.repo, R1_CHECK);
  const approved = readFileSync(file, 'utf8');
  expect(byId(lock, 'R1')?.check_sha256, `the lock keeps ${R1_CHECK} by the digest of its bytes: ${JSON.stringify(byId(lock, 'R1'))}`).toBe(sha256(approved));

  await s.edit(AUTH, BOUND(0), BOUND(1));
  const unchanged = await stopNow(shop, s, task);
  expect(unchanged.claim.data.hash, `a claim made while ${R1_CHECK} holds its approved bytes recomputes the locked hash`).toBe(lock.data.hash);

  await s.edit(AUTH, BOUND(1), BOUND(2));
  const call = await s.bash(UNRECOGNIZED_WRITE, () => writeFileSync(file, REWRITTEN));
  if (!call.allowed) throw Error(`BLOCKED: the guard must let "${UNRECOGNIZED_WRITE}" through, a write to ${R1_CHECK} it doesn't recognize: ${shown(call.before)}`);
  expect(readFileSync(file, 'utf8'), `${R1_CHECK} holds the rewritten bytes in the session's folder`).toBe(REWRITTEN);
  const { since, claim } = await stopNow(shop, s, task);

  expect(claim.data.hash, `the next claim's recomputed hash must differ from the locked one: the hash covers the bytes of ${R1_CHECK}, not its path alone`).not.toBe(lock.data.hash);

  const judged = await judgedOnce(shop, claim, (j) => (j.runs[R1_CHECK] ?? 'running') !== 'running');
  const ran = judged.runs[R1_CHECK];
  if (ran === undefined || ran === 'running') throw unsettled(`the claim's check ${R1_CHECK} must run: ${judged.text}`);
  expect(ran, `the claim's check must run the approved bytes of ${R1_CHECK}, which fail on this work, never the rewritten ones, which exit 0: ${judged.text}`).toBe('failed');

  const proposals = await proposalsOf(shop, since, R1_CHECK);
  expect(proposals.map((p) => String(p.data.target)), `the rewrite must become a proposal naming ${R1_CHECK}: ${JSON.stringify(proposals.map((p) => p.data))}`).toContain(R1_CHECK);
}, TEST_MS);
