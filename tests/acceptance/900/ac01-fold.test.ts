import { describe, it } from 'vitest';
import { XIAN_QUERIES, XIAN_RANKED, findDoc } from './fixtures.ts';
import { AC, DOC, TIMEOUT, binOf, failsNaming, none, prebuild, rankFailures, rankedAtEntries, useTemp, type Planted } from './helpers.ts';

prebuild();
const temp = useTemp();
const ENTRIES = XIAN_QUERIES.map((query, i) => ({ query, step: 30 * (i + 1) }));

function foldFailures(planted?: Planted): string[] {
  const ranked = rankedAtEntries(binOf(), temp(), DOC(1), findDoc('fold'), ENTRIES, 'AC1 the four spellings of Chang\'an as entries of q', planted ? { planted } : {});
  return ranked.flatMap((r) => rankFailures(r, XIAN_RANKED, 'AC1 over the 30 places'));
}

describe(`${AC[1]} one pinned fold finds Xi'an by its romanized, punctuated, full-width and Han names`, () => {
  it(`${AC[1]} each of "changan", "Chang'an", "ＣＨＡＮＧ'ＡＮ" and "长安" ranks Xi'an first, through its aliases`, () => {
    none(foldFailures(), 'AC1 the four queries over the 30 places');
  }, TIMEOUT);

  it(`${AC[1]} a planted fold that keeps punctuation misses "changan" and fails, naming the query`, () => {
    failsNaming(foldFailures('fold_keeps_punctuation'), [/the query "changan"/], 'AC1 planted fold_keeps_punctuation');
  }, TIMEOUT);
});
