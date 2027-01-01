// The status question matcher and answer (#83): the issue's four questions, with a tag after, are status; work is not.
// A claim's checks as the receipt reads them from the record, a check proven on a stand-in marked so (#874).
import { fixtures, type JsonValue } from '@deepbuild/contracts';
import { openRecord, testStorage, type Connection, type RecordStore } from '@deepbuild/record';
import type { LineState } from '@deepbuild/verdicts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SLOT_WAIT } from '@deepbuild/readings';
import { claimState, isStatusQuestion, statusAnswer } from '../src/verdict-chat.js';

describe('isStatusQuestion', () => {
  it('matches the four questions, in any case, with or without a one-word tag in parentheses', () => {
    for (const q of ['still going?', 'All done?', "what's next?", 'anything for me?', 'still going? (person)', '  all done ? (unplaced)']) expect(isStatusQuestion(q), q).toBe(true);
  });
  it('never matches a prompt that asks for work, a statement, one that only starts like a status question, or an instruction in the parentheses', () => {
    for (const q of ['Now add a test for total.ts.', 'all done', "what's next on the list? add it", 'still going? then stop and write the PR', 'all done? (if not, fix the failing test and push)', 'done', 'status?', 'Fix the cart total, then stop.', '']) expect(isStatusQuestion(q), q).toBe(false);
  });
});

describe('statusAnswer', () => {
  const facts = { session: '0b1dba30-7d4e-4c66-83df-ce84df27db32', agent: 'claude-code', worktree: '/tmp/w1', needsYou: 2, now: 100_000, lastStop: 40_000 };
  it('with no claim yet the session is working; the answer carries the time, the next step, the count, the worktree, the session, how to resume it and its link', () => {
    const a = statusAnswer(undefined, facts);
    expect(a).toBe('working · next: agent (for 1m) · needs you: 2\nwork: /tmp/w1 · session 0b1dba30 (claude-code) · resume: claude --resume 0b1dba30-7d4e-4c66-83df-ce84df27db32 · deep://sessions/0b1dba30-7d4e-4c66-83df-ce84df27db32');
  });
  it("a turn without a claim answers with the session's own state, the next step on you when it waits or is stuck", () => {
    expect(statusAnswer(undefined, { ...facts, state: 'stuck' }).split(' (')[0]).toBe('stuck · next: you');
    expect(statusAnswer(undefined, { ...facts, state: 'waiting' }).split(' (')[0]).toBe('waiting · next: you');
    expect(statusAnswer(undefined, { ...facts, state: 'failed' }).split(' (')[0]).toBe('failed · next: agent');
    expect(statusAnswer(undefined, { ...facts, state: 'finished' }).split(' (')[0]).toBe('finished · next: you');
    expect(statusAnswer(undefined, { ...facts, state: 'unknown' }).split(' (')[0]).toBe('unknown · next: agent');
  });
  it('with a claim the first line is its verdict line, timed from the verdict; the time reads in s, m, h or d', () => {
    const claim = { task: 'task:T', session: facts.session, created: 10_000, checks: [], state: { outcome: 'PASS' as const, requirements: [{ req: 'req:D#R1', outcome: 'PASS' as const, smallest: null, points_to: null }], running: [] } };
    const a = statusAnswer({ ...claim, verdictAt: 95_000 }, { ...facts, agent: 'codex' });
    expect(a.split('\n')[0]).toBe('PASS 1/1 · next: you (for 5s) · needs you: 2');
    expect(a).toContain('resume: codex resume 0b1dba30-7d4e-4c66-83df-ce84df27db32');
    expect(statusAnswer({ ...claim, verdictAt: 0 }, { ...facts, now: 7_200_000 })).toContain('(for 2h)');
    expect(statusAnswer({ ...claim, verdictAt: 0 }, { ...facts, now: 2 * 86_400_000 })).toContain('(for 2d)');
  });
  it("a line too wide for the room the count leaves gives its reasons way, never its outcome, and ends in the count (#1810)", () => {
    const answer = (state: LineState) =>
      statusAnswer({ task: 'task:T', session: facts.session, created: 10_000, checks: [], verdictAt: 40_000, state }, { ...facts, needsYou: 3 }).split('\n')[0]!;
    const held = answer({ outcome: null, requirements: [], running: [], held: [{ check: 'e2e', reason: 'the pool is full, its lease is held by another run' }, { check: 'unit', reason: 'the pool is full, its lease is held by another run' }] });
    expect(held).toBe('says done · 2 checks wait for the loop · next: DeepBuild (for 1m) · needs you: 3');
    const four = [1, 2, 3, 4].map((n) => ({ req: `req:D#R${n}`, outcome: 'PASS' as const, smallest: null, points_to: null }));
    const watch = answer({ outcome: 'PASS', requirements: four, running: [], tests: 12, watch: { why: "hooks don't reach DeepBuild", unsent: false } });
    expect(watch).toBe('watch-only · PASS 4/4 · 12 tests · next: you (for 1m) · needs you: 3');
    // Narrower than what it never drops, the line keeps it whole, as #83's does, with its reasons, since dropping them
    // wouldn't make it fit, and still ends in the count.
    const twelve = Array.from({ length: 12 }, (_, n) => ({ req: `req:D#R${n + 1}`, outcome: 'INCONCLUSIVE' as const, smallest: null, points_to: null }));
    const inconclusive = answer({ outcome: 'INCONCLUSIVE', requirements: twelve, running: [], watch: { why: "hooks don't reach DeepBuild", unsent: false } });
    expect(inconclusive).toBe(`watch-only: hooks don't reach DeepBuild · not verified: ${twelve.map((_, n) => `R${n + 1}`).join(', ')} · INCONCLUSIVE 0/12 (for 1m) · needs you: 3`);
  });
});

describe('claimState', () => {
  const T = 1_760_013_451_123;
  const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
  const fixture = (name: string) => fixtures(name)[0] as { v: number; id: string; kind: string; ts: number; data: Record<string, JsonValue> };
  const at = (e: ReturnType<typeof fixture>, id: string, data: Record<string, JsonValue> = {}) => ({ v: e.v, id, kind: e.kind, ts: T, data: { ...e.data, ...data } });
  let r: RecordStore;
  beforeEach(async () => { r = await openRecord({ path: 'record.db', now: () => T, storage: testStorage() }); });
  afterEach(() => r.close());

  it('a check whose requirement the record holds a stand-in for is marked proven on one; a check without is not (#874)', async () => {
    // R1's check, seq-number.sh, has no stand-in; R2's, health.sh, was proven on one.
    await r.append(core, at(fixture('definition.locked@4'), '01K74FKZVK8Q2X5R7M3N9P4T60'));
    await r.append(core, at(fixture('definition.stood_in@1'), '01K74FKZVK8Q2X5R7M3N9P4T61'));
    const claim = '01K74FKZVK8Q2X5R7M3N9P4T62';
    await r.append(core, at(fixture('claim.made@3'), claim));
    const started = fixture('run.started@2');
    const finished = fixture('run.finished@1');
    let n = 3;
    for (const check of ['.deepbuild/checks/seq-number.sh', '.deepbuild/checks/health.sh']) {
      const run = `run:01K74FKZVK8Q2X5R7M3N9P4T${String(n++)}0`;
      await r.append(core, { ...at(started, `01K74FKZVK8Q2X5R7M3N9P4T${String(n++)}0`, { run, check, claim: `claim:${claim}` }), subject: run });
      await r.append(core, at(finished, `01K74FKZVK8Q2X5R7M3N9P4T${String(n++)}0`, { run, check, outcome: 'passed' }));
    }
    const state = await claimState((q) => r.raw(q), claim, new Map());
    expect(state?.checks).toEqual([
      { check: '.deepbuild/checks/seq-number.sh', outcome: 'passed' },
      { check: '.deepbuild/checks/health.sh', outcome: 'passed', stand_in: true },
    ]);
  });

  it('a place that waits for a slot reads queued, with its requirement\'s drafted time, never held for a loop; a check about to start reads running (#3562)', async () => {
    await r.append(core, at(fixture('definition.locked@4'), '01K74FKZVK8Q2X5R7M3N9P4T60'));
    const claim = '01K74FKZVK8Q2X5R7M3N9P4T62';
    await r.append(core, at(fixture('claim.made@3'), claim));
    // seq-number.sh, drafted at 1.2 s, waits for a slot; health.sh waits for a wake-up; a place a newer snapshot took waits for nothing.
    const held = fixture('check.held@1');
    const place = (id: string, data: Record<string, JsonValue>) => r.append(core, { ...at(held, `01K74FKZVK8Q2X5R7M3N9P4T${id}`, { claim: `claim:${claim}`, ...data }), subject: `claim:${claim}` });
    await place('63', { check: '.deepbuild/checks/seq-number.sh', reason: SLOT_WAIT });
    await place('64', { check: '.deepbuild/checks/health.sh' });
    await place('65', { check: '.deepbuild/checks/old.sh', snapshot: 'older', reason: SLOT_WAIT, replaced_by: held.data.snapshot! });
    const state = await claimState((q) => r.raw(q), claim, new Map(), [{ check: '.deepbuild/checks/e2e.sh', about_s: null }]);
    expect(state?.state.queued).toEqual([{ check: '.deepbuild/checks/seq-number.sh', about_s: 1.2 }]);
    expect(state?.state.held).toEqual([{ check: '.deepbuild/checks/health.sh', reason: 'wake-up' }]);
    expect(state?.state.running).toEqual([{ check: '.deepbuild/checks/e2e.sh', about_s: null }]);
    // Once the place has its slot it is queued no more.
    await place('66', { check: '.deepbuild/checks/seq-number.sh', reason: SLOT_WAIT, started_at: T, started_by: 'slot' });
    expect((await claimState((q) => r.raw(q), claim, new Map()))?.state.queued).toBeUndefined();
  });

  it('a run still going reads running with the expected time its run.started records, and a check about to start with the time the gate gives it (#29)', async () => {
    await r.append(core, at(fixture('definition.locked@4'), '01K74FKZVK8Q2X5R7M3N9P4T60'));
    const claim = '01K74FKZVK8Q2X5R7M3N9P4T62';
    await r.append(core, at(fixture('claim.made@3'), claim));
    const run = 'run:01K74FKZVK8Q2X5R7M3N9P4T70';
    await r.append(core, { ...at(fixture('run.started@2'), '01K74FKZVK8Q2X5R7M3N9P4T71', { run, check: '.deepbuild/checks/slow.mjs', claim: `claim:${claim}` }), subject: run });
    const state = await claimState((q) => r.raw(q), claim, new Map(), [{ check: '.deepbuild/checks/journey.mjs', about_s: 94 }]);
    expect(state?.state.running).toEqual([{ check: '.deepbuild/checks/slow.mjs', about_s: 4.2 }, { check: '.deepbuild/checks/journey.mjs', about_s: 94 }]);
  });

  it('a verdict recorded at any version before the one that names files not shown to be up to date still reads, and names none', async () => {
    for (const [n, name] of ['verdict.made@1', 'verdict.made@2', 'verdict.made@3'].entries()) {
      const claim = `01K74FKZVK8Q2X5R7M3N9P4T6${n}`;
      await r.append(core, at(fixture('claim.made@3'), claim));
      await r.append(core, at(fixture(name), `01K74FKZVK8Q2X5R7M3N9P4T7${n}`, { claim: `claim:${claim}`, outcome: 'FAIL' }));
      const state = await claimState((q) => r.raw(q), claim, new Map());
      expect([name, state?.state.outcome, state?.state.unproven]).toEqual([name, 'FAIL', undefined]);
    }
  });
});
