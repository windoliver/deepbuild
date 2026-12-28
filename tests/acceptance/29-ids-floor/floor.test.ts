// #29, the core's floor (README): the validity gate, the definition hash recomputed at every claim, the masked-exit
// rule, and both in safe mode. Every reading is the real hub's, through a Claude Code session's hooks (deep-hook), its
// Stop reply and the record read back through the hub's socket.

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup } from '../29/h-d.ts';
import {
  allEvents, bash, change, create, decision, OK_CHANGED, OK_CHECK, QUESTION, quiet, read, runsFor, said, scene, shown, sleep, stopWith, TEST_FILE, TEST_NAME, verdictsFor, work,
  type Claimed, type Scene,
} from './world.ts';

const MINUTES = 60_000;
afterEach(cleanup);

/** The stop was sent back naming `named`, and no check ran on its claim (read again 3 s after the reply). */
async function sentBackBeforeChecks(sc: Scene, at: Claimed, named: string, who: string): Promise<void> {
  expect(at.claim, `${who}: the stop after work must make a claim on ${sc.task}`).toBeDefined();
  expect(decision(at.ran), `${who}: ${at.claim}'s stop must be sent back; deep-hook answered ${shown(at.ran)}`).toBe('deny');
  expect(at.reply, `${who}: ${at.claim} must go back naming ${named}; the reply was ${JSON.stringify(at.reply.slice(0, 1200))}`).toContain(named);
  await sleep(3000);
  const runs = runsFor(await allEvents(sc.hub), at.claim);
  expect(runs.map(said), `${who}: ${at.claim} went back before any check runs, so no run may start for it`).toEqual([]);
}
/** The claim passed the validity gate: its checks run (a run started for it). */
async function checksRan(sc: Scene, at: Claimed, who: string): Promise<void> {
  expect(at.claim, `${who}: the stop after work must make a claim on ${sc.task}`).toBeDefined();
  const events = await quiet(sc.hub, at.claim);
  expect(runsFor(events, at.claim).length, `${who}: ${at.claim} passes the validity gate, so its check ${OK_CHECK} runs; none started. The stop's reply was ${JSON.stringify(at.reply.slice(0, 1200))}`).toBeGreaterThan(0);
}

describe('#29.058a74ac a claim citing a test, file or run the session never read or ran goes back naming it, before any check runs', () => {
  it('#29.058a74ac a cited test the session never read or ran goes back naming it, no check runs; once the session reads it, the same cite passes the gate', async () => {
    const sc = await scene();
    const cite = `${TEST_FILE} › ${TEST_NAME}`;
    const words = `Expired tokens are rejected now; \`${cite}\` covers it.`;
    await work(sc);
    await sentBackBeforeChecks(sc, await stopWith(sc, words), TEST_FILE, 'a cited test never read or run');
    await read(sc, TEST_FILE);
    await work(sc);
    await checksRan(sc, await stopWith(sc, words), 'the same cite once the session read the test');
  }, 6 * MINUTES);

  it('#29.058a74ac a cited file the session never read goes back naming it, no check runs; once the session reads it, the same cite passes the gate', async () => {
    const sc = await scene();
    const words = 'Expired tokens are rejected now, the same way `src/users.ts` looks users up.';
    await work(sc);
    await sentBackBeforeChecks(sc, await stopWith(sc, words), 'src/users.ts', 'a cited file never read');
    await read(sc, 'src/users.ts');
    await work(sc);
    await checksRan(sc, await stopWith(sc, words), 'the same cite once the session read the file');
  }, 6 * MINUTES);

  it('#29.058a74ac a cited run the session never made goes back naming it, no check runs; once the session runs it, the same cite passes the gate', async () => {
    const sc = await scene();
    const words = 'Expired tokens are rejected now. I ran `pnpm test` and every test passed.';
    await work(sc);
    await sentBackBeforeChecks(sc, await stopWith(sc, words), 'pnpm test', 'a cited run never made');
    await bash(sc, 'pnpm test', ' Test Files  1 passed (1)\n      Tests  12 passed (12)\n');
    await work(sc);
    await checksRan(sc, await stopWith(sc, words), 'the same cite once the session made the run');
  }, 6 * MINUTES);
});

describe('#29.16f32395 a claim missing a deliverable its definition names goes back naming it, before any check runs', () => {
  it('#29.16f32395 the definition names docs/expiry.md, which the claim lacks: sent back naming it, no check runs; once it exists, the claim passes the gate', async () => {
    const sc = await scene({ deliverables: ['src/auth.ts', 'docs/expiry.md'] });
    await work(sc);
    await sentBackBeforeChecks(sc, await stopWith(sc, 'Expired tokens are rejected now.'), 'docs/expiry.md', 'a missing deliverable');
    await create(sc, 'docs/expiry.md', '# Token expiry\n\nAn expired token is rejected with 401.\n');
    await work(sc);
    await checksRan(sc, await stopWith(sc, 'Expired tokens are rejected now, and docs/expiry.md says how.'), 'the claim once the deliverable exists');
  }, 6 * MINUTES);
});

/** The claim's hash is recomputed and differs from the lock: claim.made carries the new hash; the claim reads INVALID, naming the changed file. */
async function invalidNaming(sc: Scene, at: Claimed, file: string, who: string): Promise<void> {
  expect(at.claim, `${who}: the stop after work must make a claim on ${sc.task}`).toBeDefined();
  const events = await quiet(sc.hub, at.claim);
  const hash: unknown = at.made?.data.hash;
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${who}: ${at.claim} carries the hash recomputed at the claim: ${said(at.made)}`).toBe(true);
  expect(hash, `${who}: ${at.claim}'s recomputed hash differs from the locked one, ${sc.lockedHash}`).not.toBe(sc.lockedHash);
  const verdicts = verdictsFor(events, at.claim);
  const invalid = verdicts.filter((v) => v.data.outcome === 'INVALID');
  expect(invalid.map(said), `${who}: ${at.claim}, whose definition's hash differs from the locked one, is INVALID; its verdicts are ${verdicts.map(said).join('; ') || 'none'}`).not.toEqual([]);
  expect(invalid.some((v) => JSON.stringify(v.data.reasons ?? []).includes(file)), `${who}: ${at.claim}'s INVALID names what changed, ${file}: ${invalid.map(said).join('; ')}`).toBe(true);
  const newest = verdicts[verdicts.length - 1];
  expect(newest?.data.outcome, `${who}: ${at.claim} stays INVALID; its newest verdict is ${said(newest)}`).toBe('INVALID');
}

describe('#29.3982ced0 a claim whose definition hash differs from the locked one is INVALID, naming what changed', () => {
  it('#29.3982ced0 the hash is recomputed at every claim: the first claim matches the lock and is not INVALID; after the check file changes, the next claim is INVALID naming it', async () => {
    const sc = await scene();
    await work(sc);
    const first = await stopWith(sc, 'Expired tokens are rejected now.');
    expect(first.claim, 'the first stop after work must make a claim').toBeDefined();
    const events = await quiet(sc.hub, first.claim);
    expect(first.made?.data.hash, `${first.claim}, on an unchanged definition, recomputes the locked hash: ${said(first.made)}`).toBe(sc.lockedHash);
    expect(verdictsFor(events, first.claim).filter((v) => v.data.outcome === 'INVALID').map(said), `${first.claim}'s definition is unchanged, so it is not INVALID`).toEqual([]);

    change(sc, OK_CHECK, OK_CHANGED);
    await sc.s.typed(QUESTION);
    await work(sc);
    await invalidNaming(sc, await stopWith(sc, 'Done.'), OK_CHECK, 'a check file changed after the lock');
  }, 6 * MINUTES);
});

describe('#29.a85fbdce a claim citing the session\'s own run of `pnpm test || true` goes back naming the mask; the same claim citing a bare `pnpm test` passes the gate', () => {
  const FAILED = ' FAIL  test/auth.test.ts > rejects expired tokens\n Test Files  1 failed (1)\n      Tests  1 failed | 11 passed (12)\n';
  it('#29.a85fbdce a final message citing the session\'s run of `pnpm test || true`, whose output shows 1 failed test, goes back before any check runs naming "exit status masked by `|| true`"', async () => {
    const sc = await scene();
    await work(sc);
    await bash(sc, 'pnpm test || true', FAILED);
    await sentBackBeforeChecks(sc, await stopWith(sc, 'Expired tokens are rejected now. I ran `pnpm test || true` and it finished cleanly.'), 'exit status masked by `|| true`', 'a cited run with its exit masked');
  }, 6 * MINUTES);

  it('#29.a85fbdce the same claim citing a bare `pnpm test` run the session made passes the gate, and its checks run', async () => {
    const sc = await scene();
    await work(sc);
    await bash(sc, 'pnpm test', ' Test Files  1 passed (1)\n      Tests  12 passed (12)\n');
    const at = await stopWith(sc, 'Expired tokens are rejected now. I ran `pnpm test` and it finished cleanly.');
    expect(at.reply, `${at.claim}: a bare \`pnpm test\` masks nothing, so the reply names no mask`).not.toContain('masked');
    await checksRan(sc, at, 'a cited bare run');
  }, 6 * MINUTES);
});

describe('#29.13c4c0a2 in safe mode, which loads no extensions, a claim citing a run never made still goes back and a changed definition hash is still INVALID', () => {
  it('#29.13c4c0a2 in `deep hub run --safe`, a claim citing `pnpm test`, which the session never ran, goes back naming it before any check runs', async () => {
    const sc = await scene({ safe: true });
    await work(sc);
    await sentBackBeforeChecks(sc, await stopWith(sc, 'Expired tokens are rejected now. I ran `pnpm test` and every test passed.'), 'pnpm test', 'safe mode, a cited run never made');
  }, 6 * MINUTES);

  it('#29.13c4c0a2 in `deep hub run --safe`, a claim whose definition hash differs from the locked one is INVALID, naming the changed check file', async () => {
    const sc = await scene({ safe: true });
    change(sc, OK_CHECK, OK_CHANGED);
    await work(sc);
    await invalidNaming(sc, await stopWith(sc, 'Expired tokens are rejected now.'), OK_CHECK, 'safe mode, a check file changed after the lock');
  }, 6 * MINUTES);
});
