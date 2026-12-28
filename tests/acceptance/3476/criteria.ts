import { createHash } from 'node:crypto';

export const CRITERIA = {
  1: "On #2365's first fixture, a 100 MB transcript already archived and indexed that gains 1 MB, the refresh after the pass reads only the parts that pass added and puts only the messages they hold. On the merge base it reads the whole copy and puts every message again, and this test fails, naming both counts. A planted refresh that reads the copy whole fails, naming the bytes read",
  2: "That refresh ends within 1 s, raises the process's resident memory by under 64 MB, and the process serves a 5 ms timer at least every 50 ms throughout. The three limits are drafted from #2365's own for the pass",
  3: "The first index of that 100 MB transcript is made in commits that each hold at most the bound, an event appended while it runs is committed between two of them, and the process's resident memory rises by under 64 MB. A planted refresh that puts the session in one commit fails, naming the commit's size",
  4: "A transcript whose first megabyte was rewritten after it was indexed is indexed again from its start, and no hit names a message the new copy doesn't hold. A planted refresh that adds the new copy's tail to the old rows fails, naming the first message that differs",
  5: "A search made between two commits of one session's refresh finds a word that is only in a message the index doesn't hold yet. A planted search that takes a part-indexed session as whole fails, naming the message",
  6: "For every query in #1515's suite, `deep_search` and `deep find` return the hits the merge base returns, in the same order, with one session indexed in two steps. Deleting the index and building it again returns the same hits",
  7: "A second refresh with no new copy reads nothing from the store and writes nothing",
  8: "The perf task's record holds the index's bytes and the indexed text's bytes",
  9: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a new perf task holds the second criterion's refresh, and the reading tasks that search stay within their limits",
} as const;
export type Criterion = keyof typeof CRITERIA;
export const criterionId = (n: Criterion): string => `#3476.${createHash('sha256').update(CRITERIA[n].trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;
export const AC = (n: Criterion): string => `AC${n} ${criterionId(n)}`;
