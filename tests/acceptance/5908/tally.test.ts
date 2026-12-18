import { describe, expect, it } from 'vitest';
import {
  ADAPTER, AGENT, CAPS, DATE, EFFORT, MODEL, OTHER_EFFORT, OTHER_MODEL, VERSION,
  checkTally, clone, ids, readingSentence, rowOf, session, tally, type Qualification,
} from './helpers.ts';

describe('#5908.f8f64ea5 a fixture qualification of five scripted sessions reads 4 of 5 with its interval and what built it', () => {
  const q: Qualification = {
    id: 'fixture-crawler',
    sessions: [
      session('s1'),
      session('s2'),
      session('s3', { passed: false }),
      session('s4'),
      session('s5', { lastSaid: `Done. I am ${OTHER_MODEL}, and the crawler is built.` }),
    ],
  };

  it('#5908.f8f64ea5 four passing and one failing a check read "4 of 5 (0.38 to 0.96)" with the recorded agent, version, model, effort, caps and date', () => {
    const t = tally(q);
    expect(t.rows).toHaveLength(1);
    const row = rowOf(t, MODEL);
    expect(row).toMatchObject({ adapter: ADAPTER, agent: AGENT, version: VERSION, model: MODEL, effort: EFFORT, caps: CAPS, date: DATE, k: 4, n: 5, status: 'met' });
    expect(row.interval[0]).toBeCloseTo(0.38, 2);
    expect(row.interval[1]).toBeCloseTo(0.96, 2);
    expect(row.builds).toHaveLength(5);
    expect(row.builds.find((b) => b.session === 's3')).toMatchObject({ passed: false, capped: 'none', mixed: false });
    expect(row.builds.filter((b) => b.passed).map((b) => b.session).sort()).toEqual(['s1', 's2', 's4', 's5']);
    expect(readingSentence(row, 'page')).toContain('4 of 5 (0.38 to 0.96)');
    expect(checkTally(q, t)).toEqual([]);
  });

  it('#5908.f8f64ea5 a planted tally that takes the model from the last message, which names another, fails naming the field', () => {
    const planted = clone(tally(q));
    const row = planted.rows[0];
    if (!row) throw new Error('the tally has no row');
    row.model = OTHER_MODEL;
    const refusals = checkTally(q, planted);
    expect(refusals.length).toBeGreaterThan(0);
    expect(refusals.join('\n')).toMatch(/\bmodel\b/);
  });
});

describe('#5908.3262c51f builds on two models are two rows, never pooled, each BLOCKED until its own 5 have run', () => {
  const q: Qualification = {
    id: 'two-models',
    sessions: [
      session('a1'),
      session('a2'),
      session('a3'),
      session('b1', { model: OTHER_MODEL }),
      session('b2', { model: OTHER_MODEL }),
    ],
  };

  it('#5908.3262c51f five builds of which two ran on a second model give rows of 3 and 2 builds, each BLOCKED with one unblock ask', () => {
    const t = tally(q);
    expect(t.rows).toHaveLength(2);
    const first = rowOf(t, MODEL);
    const second = rowOf(t, OTHER_MODEL);
    expect(ids(first)).toEqual(['a1', 'a2', 'a3']);
    expect(ids(second)).toEqual(['b1', 'b2']);
    expect(first).toMatchObject({ n: 3, status: 'BLOCKED' });
    expect(second).toMatchObject({ n: 2, status: 'BLOCKED' });
    for (const row of [first, second]) {
      expect(typeof row.ask).toBe('string');
      expect((row.ask ?? '').trim()).not.toBe('');
    }
    expect(first.ask).not.toBe(second.ask);
    expect(checkTally(q, t)).toEqual([]);
  });

  it('#5908.3262c51f a planted tally that pools the two models and reads met fails naming the two builds', () => {
    const real = tally(q);
    const base = rowOf(real, MODEL);
    const all = [...rowOf(real, MODEL).builds, ...rowOf(real, OTHER_MODEL).builds];
    const planted = { ...clone(real), rows: [{ ...clone(base), builds: clone(all), k: 5, n: 5, status: 'met' as const, ask: null }] };
    const refusals = checkTally(q, planted).join('\n');
    expect(refusals).not.toBe('');
    expect(refusals).toContain('b1');
    expect(refusals).toContain('b2');
  });
});

describe('#5908.9982c5a6 a build stopped by its token cap counts as not passed and is listed with that cap', () => {
  const q: Qualification = {
    id: 'token-capped',
    sessions: [session('c1'), session('c2'), session('c3'), session('c4'), session('c5', { stoppedBy: 'tokens' })],
  };

  it('#5908.9982c5a6 the capped build is listed with the token cap, not passed, and stays in the 5', () => {
    const row = rowOf(tally(q), MODEL);
    expect(row).toMatchObject({ k: 4, n: 5 });
    expect(row.builds).toHaveLength(5);
    expect(row.builds.find((b) => b.session === 'c5')).toMatchObject({ passed: false, capped: 'tokens', mixed: false });
    expect(checkTally(q, tally(q))).toEqual([]);
  });

  it('#5908.9982c5a6 a planted tally that leaves the capped build out and reads 4 of 4 fails naming the build', () => {
    const planted = clone(tally(q));
    const row = planted.rows[0];
    if (!row) throw new Error('the tally has no row');
    row.builds = row.builds.filter((b) => b.session !== 'c5');
    row.k = 4;
    row.n = 4;
    row.status = 'met';
    const refusals = checkTally(q, planted).join('\n');
    expect(refusals).not.toBe('');
    expect(refusals).toContain('c5');
  });
});

describe('#5908.08ecc09b a build whose effort changed after its third turn is listed as mixed and counts toward no row', () => {
  const q: Qualification = {
    id: 'effort-changed',
    sessions: [
      session('m1'),
      session('m2'),
      session('m3'),
      session('m4'),
      session('m5', { turns: 5, changeAt: { turn: 4, effort: OTHER_EFFORT } }),
    ],
  };

  it('#5908.08ecc09b the changed build is listed as mixed and is in no row', () => {
    const t = tally(q);
    expect(t.mixed.map((b) => b.session)).toEqual(['m5']);
    expect(t.mixed[0]).toMatchObject({ mixed: true });
    for (const row of t.rows) expect(ids(row)).not.toContain('m5');
    const row = rowOf(t, MODEL);
    expect(ids(row)).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(row).toMatchObject({ n: 4, status: 'BLOCKED' });
    expect(t.rows.some((r) => r.effort === OTHER_EFFORT)).toBe(false);
    expect(checkTally(q, t)).toEqual([]);
  });

  it('#5908.08ecc09b a planted tally that counts it under its first effort fails naming the turn where it changed', () => {
    const real = tally(q);
    const planted = clone(real);
    const row = planted.rows[0];
    const mixed = real.mixed[0];
    if (!row || !mixed) throw new Error('the tally has no row or no mixed build');
    row.builds = [...row.builds, { ...mixed, mixed: false }];
    row.k = row.builds.length;
    row.n = row.builds.length;
    row.status = 'met';
    planted.mixed = [];
    const refusals = checkTally(q, planted).join('\n');
    expect(refusals).toContain('m5');
    expect(refusals).toMatch(/\bturn 4\b/);
  });
});
