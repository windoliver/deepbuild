import { describe, expect, it } from 'vitest';
import { checkTally, clone, crawlerFixture, tally } from './helpers.ts';

describe('#5908.25919f46 the tally of #561\'s crawler fixture keeps its count, with the new fields beside it', () => {
  it('#5908.25919f46 the crawler fixture\'s tally gives the count it gave before, with what built it and the interval beside it', () => {
    const { qualification, before } = crawlerFixture();
    expect(qualification.sessions).toHaveLength(5);
    const passed = qualification.sessions.filter((s) => s.stoppedBy === null && s.checks.length > 0 && s.checks.every((c) => c.passed)).length;
    expect(before).toEqual({ k: passed, n: 5 });
    const t = tally(qualification);
    expect(t.qualification).toBe(qualification.id);
    expect(t.rows).toHaveLength(1);
    const row = t.rows[0];
    if (!row) throw new Error('the tally has no row');
    expect({ k: row.k, n: row.n }).toEqual(before);
    expect(row.builds).toHaveLength(5);
    const turn = qualification.sessions[0]?.turns[0];
    expect(row).toMatchObject({ agent: turn?.agent, version: turn?.version, model: turn?.model, effort: turn?.effort, caps: qualification.sessions[0]?.caps, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}/) });
    expect(row.interval).toHaveLength(2);
    expect(row.interval[0]).toBeLessThanOrEqual(row.k / row.n);
    expect(row.interval[1]).toBeGreaterThanOrEqual(row.k / row.n);
    expect(row.status).toBe(row.k >= 4 ? 'met' : 'not met');
    expect(checkTally(qualification, t)).toEqual([]);
  });

  it.each([-1, 1])('#5908.25919f46 a planted change of %i to the crawler\'s count fails naming the qualification', (by) => {
    const { qualification } = crawlerFixture();
    const planted = clone(tally(qualification));
    const row = planted.rows[0];
    if (!row) throw new Error('the tally has no row');
    row.k = row.k + by >= 0 && row.k + by <= row.n ? row.k + by : row.k - by;
    const refusals = checkTally(qualification, planted).join('\n');
    expect(refusals).not.toBe('');
    expect(refusals).toContain(qualification.id);
  });
});
