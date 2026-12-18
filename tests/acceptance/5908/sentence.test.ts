import { describe, expect, it } from 'vitest';
import { AGENT, DATE, EFFORT, MODEL, checkSentence, readingSentence, rowOf, session, tally, type Qualification } from './helpers.ts';

const q: Qualification = {
  id: 'fixture-crawler',
  sessions: [session('s1'), session('s2'), session('s3', { passed: false }), session('s4'), session('s5')],
};

describe('#5908.081690b7 the reading\'s sentence holds the count, the interval, the agent, the model, the effort and the date', () => {
  it.each(['page', 'hand-off'] as const)('#5908.081690b7 on the %s the sentence holds all six parts and passes the view\'s check', (where) => {
    const row = rowOf(tally(q), MODEL);
    const text = readingSentence(row, where);
    for (const part of ['4 of 5', '0.38 to 0.96', AGENT, MODEL, EFFORT, DATE]) expect(text, `the ${where}'s sentence: ${text}`).toContain(part);
    expect(checkSentence(text, row)).toEqual([]);
  });

  it('#5908.081690b7 a planted sentence that reads "met" alone fails the view\'s check, naming each missing part', () => {
    const row = rowOf(tally(q), MODEL);
    const refusals = checkSentence('met', row);
    expect(refusals.length).toBeGreaterThan(0);
    const said = refusals.join('\n');
    for (const part of ['count', 'interval', 'agent', 'model', 'effort', 'date']) expect(said, `the refusal names the missing ${part}`).toMatch(new RegExp(`\\b${part}\\b`));
  });

  it('#5908.081690b7 a planted sentence missing only the effort fails naming the effort and no part it holds', () => {
    const row = rowOf(tally(q), MODEL);
    const planted = `4 of 5 (0.38 to 0.96), built by ${AGENT} on ${MODEL}, ${DATE}`;
    const said = checkSentence(planted, row).join('\n');
    expect(said).toMatch(/\beffort\b/);
    for (const part of ['count', 'interval', 'agent', 'date']) expect(said).not.toMatch(new RegExp(`\\b${part}\\b`));
  });
});
