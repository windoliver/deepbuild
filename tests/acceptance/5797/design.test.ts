import { describe, expect, it } from 'vitest';
import { CRITERIA, designSentences } from './helpers.ts';

describe(`${CRITERIA[1]} the design says what a linear write draws before step 1`, () => {
  it(`${CRITERIA[1]} Logic: interpolated writes says a linear write shows step 0's value from t(0) up to t(1), and Particles: space and paths holds step 0 at t = 0 as drawing shows it`, () => {
    const logic = designSentences('#### Logic: interpolated writes');
    const particles = designSentences('#### Particles `particles@1`: space and paths');
    const firstStep = logic.filter((s) => /from t\(0\) up to t\(1\)/.test(s) && /(shows|draws|holds) step 0's value/.test(s));
    expect(firstStep, `a sentence of Logic: interpolated writes says a linear write shows step 0's value from t(0) up to t(1):\n  ${logic.filter((s) => /t\(0\)|step 0/.test(s)).join('\n  ')}`).not.toEqual([]);
    const oldestStep = particles.filter((s) => /oldest kept step/.test(s) && /step 0 at t = 0/.test(s) && /holds (that step|step 0)/.test(s) && /drawing/.test(s));
    expect(oldestStep, `the oldest-step rule of Particles: space and paths holds step 0 at t = 0 as drawing does:\n  ${particles.filter((s) => /oldest/.test(s)).join('\n  ')}`).not.toEqual([]);
  });
});
