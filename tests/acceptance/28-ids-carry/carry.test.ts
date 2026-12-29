import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord, type RecordStore, type Row } from '../../../packages/record/src/index.ts';
import { moreRuns, recordVerdict, markStale, selectReruns, staleReason, verdict, verdictHash } from '../../../packages/verdicts/src/index.ts';
import type { ClaimInput, Run, Verdict } from '../../../packages/verdicts/src/index.ts';
import { COMMIT, DAY, ENV, T0, check, claim, commitOf, failure, reqId, requirement, run, sameSet, selectionProblems, ulidAt } from '../28/helpers.ts';
import { referenceVerdict } from '../28/reference.ts';

const C = commitOf('C');
const D = COMMIT;
const CLAIM = 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H';
const OLD_CLAIM = 'claim:01K74G1Z3X5V7T9R1P3N5M7K9A';
const bare = (handle: string): string => handle.replace(/^claim:/, '');

async function withRecord(body: (record: RecordStore) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'da28-ids-carry-'));
  const record = await openRecord({ path: join(dir, 'record.db'), now: () => T0 });
  try {
    await body(record);
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
const verdictRows = async (record: RecordStore, handle: string): Promise<Row[]> =>
  (await record.table('verdicts')).rows.filter((r) => r.claim_id === bare(handle));
const CORE = { writer: 'core', actor: 'you', scope: 'you' };
async function recordRun(record: RecordStore, r: Run): Promise<void> {
  await record.append(CORE, { v: 1, id: ulidAt(r.ended - 1), kind: 'run.started', subject: r.run, ts: r.ended - 1, data: { run: r.run, check: r.check, claim: r.claim, commit: r.commit } });
  await record.append(CORE, {
    v: 1, id: ulidAt(r.ended), kind: 'run.finished', subject: r.run, ts: r.ended,
    data: { run: r.run, outcome: r.outcome, tests_run: r.tests_run, passed: r.outcome === 'passed' ? r.tests_run : 0, runs: 1, evidence: [], check: r.check, assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: 'local' },
  });
}
const runRows = async (record: RecordStore, handle: string): Promise<Row[]> =>
  (await record.table('runs')).rows.filter((r) => r.claim_id === bare(handle));
const asRecorded = (runs: readonly Run[], rows: readonly Row[]): Run[] => runs.map((r) => {
  const row = rows.find((w) => w.id === r.run.replace(/^run:/, ''));
  return { ...r, claim: `claim:${String(row?.claim_id)}`, check: String(row?.check_id), commit: String(row?.commit_sha), outcome: String(row?.outcome) as Run['outcome'] };
});
const resultOf = (v: Verdict, id: string) => v.checks.find((c) => c.check === id);

describe('#28.db9d8e6e A new commit makes the old verdict stale', () => {
  it('a verdict at one commit reads stale on the next commit, and verdict.stale lands in the record', async () => {
    const unit = check('unit');
    const v = verdict(claim({ commit: C, checks: [unit], runs: [run(unit, C, 'passed')] }));
    expect(v.outcome).toBe('PASS');
    expect(staleReason(v, C)).toBeNull();
    expect(staleReason(v, D)).toEqual(expect.any(String));
    await withRecord(async (record) => {
      const recorded = await recordVerdict(record, v, T0 + 1);
      expect(await markStale(record, recorded, v, C, T0 + 2)).toBe(false);
      expect((await verdictRows(record, CLAIM)).map((r) => Number(r.stale))).toEqual([0]);
      expect(await markStale(record, recorded, v, D, T0 + 3)).toBe(true);
      expect((await verdictRows(record, CLAIM)).map((r) => Number(r.stale))).toEqual([1]);
    });
  });
});

describe('#28.01fda197 a changed path no declared input covers reruns every check; a covered one reruns only its check', () => {
  const a = check('A', { inputs: ['src/**'], covers: [reqId(1)] });
  const b = check('B', { inputs: ['docs/**'], covers: [reqId(2)] });
  const aRun = run(a, C, 'passed');
  const bRun = run(b, C, 'passed');
  const at = (paths: string[]): ClaimInput => claim({
    commit: D, requirements: [requirement(1), requirement(2)], checks: [a, b], runs: [aRun, bRun], changes: [{ from: C, paths }],
  });
  it('a commit that changes only scripts/build.sh reruns A and B, carrying neither old result', () => {
    const sel = selectReruns(at(['scripts/build.sh']));
    expect(selectionProblems(sel, ['A', 'B'], [])).toEqual([]);
    expect(sel.kept.A ?? [], 'A on scripts/build.sh').toEqual([]);
    expect(sel.kept.B ?? [], 'B on scripts/build.sh').toEqual([]);
  });
  it('a commit that changes only src/a.ts reruns A and keeps B\'s result', () => {
    const sel = selectReruns(at(['src/a.ts']));
    expect(selectionProblems(sel, ['A'], ['B'])).toEqual([]);
    expect(sel.kept.B).toEqual([bRun.run]);
  });
});

describe('#28.a1f0d956 a fixture a test check read on its last run is one of its inputs', () => {
  const fixtures = check('fixtures:prices', { inputs: ['fixtures/**'], covers: [reqId(1)] });
  const t = check('unit:prices', { inputs: ['src/**'], covers: [reqId(1)] });
  const P = commitOf('P');
  const before = [run(fixtures, P, 'passed'), run(t, P, 'passed', { reads: ['src/total.ts', 'fixtures/prices.json'] })];
  const changes = [{ from: P, paths: ['fixtures/prices.json'] }];
  it('a commit that only changes a price in that fixture reruns C and T', () => {
    const sel = selectReruns(claim({ checks: [fixtures, t], runs: before, changes }));
    expect(selectionProblems(sel, ['fixtures:prices', 'unit:prices'], [])).toEqual([]);
  });
  it('when T\'s assertion breaks on the new commit, the claim is FAIL naming T', () => {
    const after = [run(fixtures, D, 'passed'), run(t, D, 'failed', { failures: [failure('prices.test.ts › totals the cart')] })];
    const v = verdict(claim({ checks: [fixtures, t], runs: [...before, ...after], changes }));
    expect(resultOf(v, 'unit:prices')?.outcome).toBe('FAIL');
    expect(v.outcome).toBe('FAIL');
    expect(v.reasons.join('\n')).toContain('unit:prices');
  });
});

describe('#28.b89748ce an INCONCLUSIVE check carries as INCONCLUSIVE while none of its inputs changed', () => {
  const flaky = check('unit:flaky', { inputs: ['src/**'], accept: '10%', covers: [reqId(1)] });
  const docs = check('docs', { inputs: ['docs/**'], covers: [reqId(2)] });
  const P = commitOf('P');
  const parentRuns: Run[] = [run(flaky, P, 'failed'), run(flaky, P, 'passed'), run(docs, P, 'passed')];
  const at = (paths: string[]): ClaimInput => claim({
    requirements: [requirement(1), requirement(2)], checks: [flaky, docs], runs: parentRuns, changes: [{ from: P, paths }],
  });
  it('is INCONCLUSIVE on the parent commit and stays so, with no new run, on a commit that changes none of its inputs', () => {
    const v = verdict(claim({ commit: P, requirements: [requirement(1), requirement(2)], checks: [flaky, docs], runs: parentRuns }));
    expect(resultOf(v, 'unit:flaky')?.outcome).toBe('INCONCLUSIVE');
    const claimAtD = at(['docs/guide.md']);
    const sel = selectReruns(claimAtD);
    expect(sel.rerun).not.toContain('unit:flaky');
    expect(sameSet(sel.kept['unit:flaky'] ?? [], [parentRuns[0]!.run, parentRuns[1]!.run])).toBe(true);
    const result = resultOf(verdict(claimAtD), 'unit:flaky');
    expect(result?.outcome).toBe('INCONCLUSIVE');
    expect(sameSet(result?.counted ?? [], [parentRuns[0]!.run, parentRuns[1]!.run])).toBe(true);
    expect(moreRuns(flaky, ['failed', 'passed'])).toBe(0);
  });
  it('runs again on a commit that changes one of its inputs', () => {
    expect(selectReruns(at(['src/cart.ts'])).rerun).toContain('unit:flaky');
  });
});

describe('#28.4ed2e64e a PASS never carries across tool versions or the environment profile', () => {
  it('a PASS on Node 20 doesn\'t count for the same commit run on Node 22', () => {
    const unit = check('unit', { tools: { node: '22.11.0', vitest: '5.0.5' } });
    const on20 = run(unit, D, 'passed', { tools: { node: '20.18.0', vitest: '5.0.5' } });
    const c = claim({ checks: [unit], runs: [on20] });
    expect(selectReruns(c).rerun).toContain('unit');
    const v = verdict(c);
    expect(resultOf(v, 'unit')?.counted).toEqual([]);
    expect(v.outcome).not.toBe('PASS');
  });
  it('a journey PASS at 1280×720 doesn\'t count for the journey whose viewport is now 1440×900', () => {
    const journey = check('journey:checkout', { depth: 'journey', proof: 'journey', environment: { ...ENV, browser: 'chromium-1200', viewport: '1440x900' } });
    const old = run(journey, D, 'passed', { environment: { ...ENV, browser: 'chromium-1200', viewport: '1280x720' } });
    const c = claim({ requirements: [requirement(1, { depth: 'journey' })], checks: [journey], runs: [old] });
    expect(selectReruns(c).rerun).toContain('journey:checkout');
    const v = verdict(c);
    expect(resultOf(v, 'journey:checkout')?.counted).toEqual([]);
    expect(v.outcome).not.toBe('PASS');
  });
});

describe('#28.2ec89f99 a result whose evidence retention removed never carries, and the old verdict stays as it was', () => {
  it('a new claim at D runs A again, is FAIL when that run fails, and leaves the old claim\'s verdict row, its runs and its verdict record hash unchanged', async () => {
    const a = check('A', { inputs: ['src/**'], covers: [reqId(1)] });
    const b = check('B', { inputs: ['docs/**'], covers: [reqId(2)] });
    const now = T0 + 40 * DAY;
    const then = now - 35 * DAY;
    const reqs = [requirement(1), requirement(2)];
    const aC = run(a, C, 'passed', { claim: OLD_CLAIM, ended: then });
    const bC = run(b, C, 'passed', { claim: OLD_CLAIM, ended: then + 1 });
    const oldClaim = (runs: Run[]): ClaimInput => claim({ claim: OLD_CLAIM, commit: C, requirements: reqs, checks: [a, b], runs, now: then });
    const old = verdict(oldClaim([aC, bC]));
    expect(old.outcome).toBe('PASS');
    const oldHash = verdictHash(old);
    await withRecord(async (record) => {
      await recordRun(record, aC);
      await recordRun(record, bC);
      await recordVerdict(record, old, then + 2);
      const oldRows = await verdictRows(record, OLD_CLAIM);
      const oldRuns = await runRows(record, OLD_CLAIM);
      expect(oldRuns.map((r) => r.outcome), OLD_CLAIM).toEqual(['passed', 'passed']);
      expect(verdictHash(verdict(oldClaim(asRecorded([aC, bC], oldRuns)))), OLD_CLAIM).toBe(oldHash);
      const removed = { ...aC, kept: false };
      const next = (runs: Run[]): ClaimInput => claim({
        commit: D, requirements: reqs, checks: [a, b], runs, changes: [{ from: C, paths: ['docs/guide.md'] }], now,
      });
      expect(selectReruns(next([removed, bC])).rerun, CLAIM).toContain('A');
      const aD = run(a, D, 'failed', { ended: now - 2 });
      const bD = run(b, D, 'passed', { ended: now - 1 });
      const v = verdict(next([removed, bC, aD, bD]));
      expect(v.outcome, CLAIM).toBe('FAIL');
      expect(resultOf(v, 'A')?.counted, CLAIM).toEqual([aD.run]);
      await recordRun(record, aD);
      await recordRun(record, bD);
      await recordVerdict(record, v, now);
      expect(await runRows(record, OLD_CLAIM), OLD_CLAIM).toEqual(oldRuns);
      expect(verdictHash(verdict(oldClaim(asRecorded([aC, bC], await runRows(record, OLD_CLAIM))))), OLD_CLAIM).toBe(oldHash);
      expect((await verdictRows(record, CLAIM)).map((r) => r.outcome), CLAIM).toEqual(['FAIL']);
      expect(await verdictRows(record, OLD_CLAIM), OLD_CLAIM).toEqual(oldRows);
      expect(oldRows.map((r) => r.outcome), OLD_CLAIM).toEqual(['PASS']);
      expect(String(oldRows[0]?.requirements), OLD_CLAIM).toContain(aC.run);
    });
  });
});

describe('#28.66edef46 each requirement outcome lists the runs it counted by handle, carried runs included', () => {
  it('B\'s PASS at C carries to D, B\'s requirement on D lists B\'s run at C, and the reference recomputes D from the listed runs', async () => {
    const a = check('A', { inputs: ['src/**'], covers: [reqId(1)] });
    const b = check('B', { inputs: ['docs/**'], covers: [reqId(2)] });
    const aC = run(a, C, 'passed');
    const bC = run(b, C, 'passed');
    const aD = run(a, D, 'passed');
    const input = claim({
      commit: D, requirements: [requirement(1), requirement(2)], checks: [a, b], runs: [aC, bC, aD], changes: [{ from: C, paths: ['src/a.ts'] }],
    });
    const v = verdict(input);
    const r2 = v.requirements.find((r) => r.req === reqId(2));
    expect(r2?.runs.counted, reqId(2)).toEqual([bC.run]);
    expect(v.requirements.find((r) => r.req === reqId(1))?.runs.counted, reqId(1)).toEqual([aD.run]);
    const listed = new Set(v.requirements.flatMap((r) => r.runs.counted));
    const fromListed = { ...input, runs: input.runs.filter((r) => listed.has(r.run)) };
    const ref = referenceVerdict(fromListed);
    expect(ref.outcome).toBe(v.outcome);
    expect(ref.requirements.map((r) => [r.req, r.outcome])).toEqual(v.requirements.map((r) => [r.req, r.outcome]));
    expect(ref.checks.map((c) => [c.check, c.outcome, [...c.counted].sort()])).toEqual(v.checks.map((c) => [c.check, c.outcome, [...c.counted].sort()]));
    expect(v.outcome).toBe('PASS');
    await withRecord(async (record) => {
      await recordVerdict(record, v, T0 + 1);
      const [row] = await verdictRows(record, CLAIM);
      const made = JSON.parse(String(row?.requirements)) as { req: string; runs: { counted: string[] } }[];
      expect(made.find((r) => r.req === reqId(2))?.runs.counted, reqId(2)).toEqual([bC.run]);
    });
  });
});

describe('#28.7241672d a verdict that rises adds a row, and the claim\'s verdict_id names the newest', () => {
  it('BLOCKED on a missing secret, then FAIL once the unit check fails on every real run', async () => {
    const unit = check('unit', { covers: [reqId(1)] });
    const journey = check('journey:pay', { depth: 'journey', proof: 'journey', covers: [reqId(2)] });
    const reqs = [requirement(1), requirement(2, { depth: 'journey' })];
    const missing = run(journey, D, 'missing');
    const blocked = verdict(claim({ requirements: reqs, checks: [unit, journey], runs: [missing] }));
    expect(blocked.outcome, CLAIM).toBe('BLOCKED');
    const failed = verdict(claim({ requirements: reqs, checks: [unit, journey], runs: [missing, run(unit, D, 'failed')] }));
    expect(failed.outcome, CLAIM).toBe('FAIL');
    await withRecord(async (record) => {
      const first = await recordVerdict(record, blocked, T0 + 1000);
      const blockedRow = (await verdictRows(record, CLAIM)).find((r) => r.id === first.id);
      expect(blockedRow?.outcome, CLAIM).toBe('BLOCKED');
      const second = await recordVerdict(record, failed, T0 + 2000);
      const rows = await verdictRows(record, CLAIM);
      expect(rows.length, CLAIM).toBe(2);
      expect(rows.find((r) => r.id === first.id), CLAIM).toEqual(blockedRow);
      expect(rows.find((r) => r.id === second.id)?.outcome, CLAIM).toBe('FAIL');
      const claimRow = (await record.table('claims')).rows.find((r) => r.id === bare(CLAIM));
      expect(claimRow?.verdict_id, CLAIM).toBe(second.id);
    });
  });
});
