import { describe, expect, it } from 'vitest';
import { openItemId, verdict } from '../../../packages/verdicts/src/index.ts';
import { check, claim, COMMIT, DAY, reqId, reqOf, requirement, run, text } from '../28/helpers.ts';
import { genClaim } from '../28/generate.ts';

const R1 = reqId(1), R2 = reqId(2), R3 = reqId(3);

describe("#28.00fc2dfd a claim covered only by its own agent's checks never passes", () => {
  it("a requirement whose only cover is the agent's own passing check isn't PASS, and an approved check beside it passes", () => {
    const own = check('own-unit', { source: 'own' });
    const v = verdict(claim({ checks: [own], runs: [run(own, COMMIT, 'passed')] }));
    expect(reqOf(v, R1).outcome).toBe('INCONCLUSIVE');
    expect(v.outcome).not.toBe('PASS');
    const spec = check('spec-unit', { source: 'spec' });
    const w = verdict(claim({ checks: [own, spec], runs: [run(own, COMMIT, 'passed'), run(spec, COMMIT, 'passed')] }));
    expect(w.outcome).toBe('PASS');
  });

  it("on 2,000 generated claims with every check made the agent's own, none passes", () => {
    const passed: string[] = [];
    for (let seed = 1; seed <= 2000; seed++) {
      const g = genClaim(seed);
      if (!g.checks.length || g.requirements.every((q) => q.oracle === 'person')) continue;
      const v = verdict({ ...g, checks: g.checks.map((c) => ({ ...c, source: 'own' as const })) });
      if (v.outcome === 'PASS') passed.push(g.claim);
    }
    expect(passed).toEqual([]);
  });

  it("a claim with no requirements and only the agent's own passing checks isn't PASS", () => {
    const own = check('own-unit', { source: 'own', covers: [] });
    const v = verdict(claim({ requirements: [], checks: [own], runs: [run(own, COMMIT, 'passed')] }));
    expect(v.outcome).not.toBe('PASS');
  });
});

describe('#28.0b39593a no check selected or a requirement no check covers is INVALID naming it; own-only cover is INCONCLUSIVE with one ask', () => {
  it('a claim with no check selected is INVALID, naming each requirement', () => {
    const v = verdict(claim({ requirements: [requirement(1), requirement(2)], checks: [] }));
    expect(v.outcome).toBe('INVALID');
    expect(text(v.reasons)).toContain(R1);
    expect(text(v.reasons)).toContain(R2);
  });

  it('a requirement no check covers is INVALID, naming it, though the other passes', () => {
    const unit = check('unit');
    const v = verdict(claim({ requirements: [requirement(1), requirement(2)], checks: [unit], runs: [run(unit, COMMIT, 'passed')] }));
    expect(reqOf(v, R1).outcome).toBe('PASS');
    expect(reqOf(v, R2).outcome).toBe('INVALID');
    expect(v.outcome).toBe('INVALID');
    expect(text(v.reasons)).toContain(R2);
  });

  it("a requirement covered at its depth only by the agent's own passing check is INCONCLUSIVE with one ask to approve that check", () => {
    const own = check('own-unit', { source: 'own' });
    const v = verdict(claim({ checks: [own], runs: [run(own, COMMIT, 'passed')] }));
    expect(reqOf(v, R1).outcome).toBe('INCONCLUSIVE');
    expect(v.outcome).toBe('INCONCLUSIVE');
    expect(v.asks.length).toBe(1);
    expect(v.asks[0]!.check).toBe('own-unit');
    expect(v.asks[0]!.question).toContain('own-unit');
  });
});

describe('#28.6f754702 a requirement that needs a journey is PASS on a unit test and a journey, INVALID on the unit test alone', () => {
  const unit = check('unit');
  const journey = check('journey:checkout', { depth: 'journey', proof: 'journey' });
  const needs = [requirement(1, { depth: 'journey' })];

  it('covered by a passing unit test and a passing journey, it is PASS', () => {
    const v = verdict(claim({ requirements: needs, checks: [unit, journey], runs: [run(unit, COMMIT, 'passed'), run(journey, COMMIT, 'passed')] }));
    expect(reqOf(v, R1).outcome).toBe('PASS');
    expect(v.outcome).toBe('PASS');
  });

  it('covered by the passing unit test alone, it is INVALID, naming the depth it needs', () => {
    const v = verdict(claim({ requirements: needs, checks: [unit], runs: [run(unit, COMMIT, 'passed')] }));
    expect(reqOf(v, R1).outcome).toBe('INVALID');
    expect(v.outcome).toBe('INVALID');
    const why = text(v.reasons);
    expect(why).toContain(R1);
    expect(why).toContain('journey');
  });
});

describe('#28.1f3f96bd a failing unit check fails the claim at once beside a running journey; a passing one leaves it pending; a missing secret blocks at once', () => {
  const unit = check('unit');
  const journey = check('journey:checkout', { depth: 'journey', proof: 'journey', state: 'running', deadline: '6 min' });
  const needs = [requirement(1, { depth: 'journey' })];

  it('with the unit check failing and the six-minute journey running, the claim is FAIL at once and its agent is sent back', () => {
    const v = verdict(claim({ requirements: needs, checks: [unit, journey], runs: [run(unit, COMMIT, 'failed')] }));
    expect(v.outcome).toBe('FAIL');
    expect(v.send_backs.length).toBe(1);
    expect(v.send_backs[0]!.checks).toContain('unit');
  });

  it('with the unit check passing, the claim stays pending, with no INCONCLUSIVE and no open item for the running journey', () => {
    const v = verdict(claim({ requirements: needs, checks: [unit, journey], runs: [run(unit, COMMIT, 'passed')] }));
    expect(v.outcome).toBe('pending');
    expect(v.checks.map((c) => c.outcome)).not.toContain('INCONCLUSIVE');
    expect(v.requirements.map((r) => r.outcome)).not.toContain('INCONCLUSIVE');
    expect(v.open_items).toEqual([]);
  });

  it('while a requirement waits on your taste answer, a missing secret makes the claim BLOCKED with one unblock ask and none for the taste call', () => {
    const pay = check('pay', { covers: [R1, R3] });
    const v = verdict(claim({
      requirements: [requirement(1), requirement(2, { oracle: 'person', ask: 'ask:01K74TASTE0000000000000000' }), requirement(3, { oracle: 'model' })],
      checks: [pay], runs: [run(pay, COMMIT, 'missing')],
    }));
    expect(reqOf(v, R2).outcome).toBe('pending');
    expect(v.outcome).toBe('BLOCKED');
    expect(v.asks.length).toBe(1);
    expect(v.asks[0]!.kind).toBe('unblock');
    expect(v.asks[0]!.question).toContain('STRIPE_TEST_KEY');
    expect(v.asks.filter((a) => a.req === R2 || a.req === R3 || a.kind === 'taste')).toEqual([]);
  });
});

describe('#28.885caac1 a journey that never started keeps the claim pending and stale, or leaves a failed reproduction check to decide it', () => {
  const unit = check('unit');
  const repro = check('repro', { covers: [R1] });

  it('a journey that never started because the next claim changed its inputs leaves the claim pending and stale, never PASS or INVALID', () => {
    const journey = check('journey:checkout', { depth: 'journey', proof: 'journey', state: 'never_started', never_started: 'newer_claim' });
    const v = verdict(claim({ checks: [unit, journey], runs: [run(unit, COMMIT, 'passed')] }));
    expect(v.outcome, v.claim).toBe('pending');
    expect(v.stale, v.claim).toBe(true);
    expect(v.checks.find((c) => c.check === 'journey:checkout')?.outcome, v.claim).toBe('pending');
    expect(v.open_items.filter((i) => i.check === 'journey:checkout'), v.claim).toEqual([]);
  });

  it('a journey that never started because its reproduction check failed leaves the claim FAIL naming that check, with no INVALID', () => {
    const journey = check('journey:checkout', { depth: 'journey', proof: 'journey', state: 'never_started', never_started: 'quick_check_failed' });
    const v = verdict(claim({ checks: [repro, journey], runs: [run(repro, COMMIT, 'failed')] }));
    expect(v.outcome, v.claim).toBe('FAIL');
    expect(text(v.reasons), v.claim).toContain('repro');
    expect([...v.checks.map((c) => c.outcome), ...v.requirements.map((r) => r.outcome)], v.claim).not.toContain('INVALID');
    expect(v.open_items.filter((i) => i.check === 'journey:checkout'), v.claim).toEqual([]);
  });
});

describe('#28.5f6744e1 a missing secret records one open item naming what closes it, raised again it stays one; a flaky item adds nothing to Needs you', () => {
  const pay = check('pay');
  const first = verdict(claim({ checks: [pay], runs: [run(pay, COMMIT, 'missing'), run(pay, COMMIT, 'missing')] }));

  it('the BLOCKED claim has one open item, naming the secret that would close it', () => {
    expect(first.outcome).toBe('BLOCKED');
    expect(first.open_items.length).toBe(1);
    expect(first.open_items[0]!.check).toBe('pay');
    expect(first.open_items[0]!.closes_with.evidence).toContain('STRIPE_TEST_KEY');
  });

  it('raised again by a later run, and in other case and spacing, it is the same one record', () => {
    const again = verdict(claim({ checks: [pay], runs: [run(pay, COMMIT, 'missing')], now: claim().now + DAY }));
    const ids = new Set([...first.open_items, ...again.open_items].map((i) => i.id));
    expect(ids.size).toBe(1);
    const item = first.open_items[0]!;
    expect(openItemId(`  ${item.text.toUpperCase()}  .`, item.scope)).toBe(item.id);
  });

  it("a flaky check's INCONCLUSIVE open item adds nothing to Needs you", () => {
    const flaky = check('flaky');
    const v = verdict(claim({ checks: [flaky], runs: [run(flaky, COMMIT, 'passed'), run(flaky, COMMIT, 'failed')] }));
    expect(v.outcome).toBe('INCONCLUSIVE');
    expect(v.open_items.length).toBe(1);
    expect(v.open_items[0]!.needs_you).toBe(false);
    expect(v.asks).toEqual([]);
  });
});
