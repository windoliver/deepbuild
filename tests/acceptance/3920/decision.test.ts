import { expect, test } from 'vitest';
import { designSentences } from './helpers.ts';

const HOLD = /\b(push(es|ing)?|PRs?|pull requests?|merg(e|es|ing))\b/i;
const LATE = /\blate\b|\backnowledg/i;

test('#3920 AC1: the Hook protocol or Before each command section says in one sentence what a matched push, PR or merge hold does when the hub is late', () => {
  const said = designSentences('Hook protocol', 'Before each command').filter((s) => HOLD.test(s) && LATE.test(s));
  expect(said.length, 'no sentence in docs/technical-design.md\'s Hook protocol or Before each command names push, PR or merge together with a late or unacknowledging hub').toBeGreaterThan(0);
});
