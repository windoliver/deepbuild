import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import * as t83 from '../83/helpers.ts';
import { fixtureRun, git, ID, MIN, mergeBaseSha, REPO, ruleFailures, ruleTexts, tokenFailures } from './helpers.ts';

afterAll(t83.cleanup, 60_000);

const RULES = 'crates/deep-hook/default-rules.json';

describe(`AC4 ${ID.tokens} Every changed line's token count is at or under its count on the merge base`, () => {
  it(`AC4 ${ID.tokens} each default rule's reason and next_step, and each line the fixture run's hub sent into the chat, counts at most its merge base line's tokens, and none is new`, async () => {
    const sha = mergeBaseSha();
    expect(ruleFailures(ruleTexts(git('show', `${sha}:${RULES}`)), ruleTexts(readFileSync(join(REPO, RULES), 'utf8')))).toEqual([]);
    const base = await fixtureRun(await t83.mergeBase());
    const here = await fixtureRun(t83.CURRENT);
    expect(tokenFailures(base, here)).toEqual([]);
  }, 45 * MIN);
});
