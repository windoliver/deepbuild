import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { tokens } from '../2697/helpers.ts';
import { CANVAS, failsNaming, none, read } from '../3519/helpers.ts';
import { AC1, BASE_CANVAS, CEILING, MERGE_BASE_TOKENS, wordsFailures } from './helpers.ts';

test(`${AC1} the canvas skill holds no craft check's description, threshold or fix and is at most ${CEILING} tokens by the pinned tokenizer, and the merge base's, ${MERGE_BASE_TOKENS} tokens, fails, naming its count`, () => {
  const skill = read(CANVAS);
  const base = readFileSync(BASE_CANVAS, 'utf8');
  console.log(`${CANVAS}: ${tokens(skill)} tokens; the merge base's: ${tokens(base)} tokens`);
  none(wordsFailures(skill, CANVAS), `${CANVAS} against craft.json and the ceiling`);
  failsNaming(wordsFailures(base, 'the merge base\'s canvas skill'), [String(MERGE_BASE_TOKENS)], 'the merge base\'s canvas skill');
});
