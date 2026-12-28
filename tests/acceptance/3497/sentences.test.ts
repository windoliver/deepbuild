import { describe, expect, it } from 'vitest';
import { AC2, AC3, LANE_WAIT_MS, PLANT, PR_LINE, STALE_SENTENCE, STALE_WORDS, UNPUSHED_SENTENCE, UNPUSHED_WORDS, linesNaming, reached, rowsShowing, run, show, tail, words } from './helpers.ts';

describe('the plain words lane judges the sentences of the rows its run draws', () => {
  it(`${AC2}: with the merge base's sentences, the run fails on the stale row's and the unpushed flag's strings, naming each and its plain words`, async () => {
    const list = words();
    const planted = await run(PLANT.oldSentences);
    show(PLANT.oldSentences, planted, [`DEEP_HUB_PLANT=${PLANT.oldSentences}: the stale row and the unpushed flag say the merge base's sentences`]);
    expect(reached(planted.dump, 'states', 'stale').filter((row) => planted.dump.shown.some((item) => item.row === row && item.text.includes(STALE_SENTENCE))), `no stale row shows "${STALE_SENTENCE}" on the page or in its detail; the plant was never drawn`).not.toEqual([]);
    expect(rowsShowing(planted.dump, 'flags', 'unpushed', UNPUSHED_SENTENCE), `no unpushed row on the page shows "${UNPUSHED_SENTENCE}"; the plant was never drawn`).not.toEqual([]);
    expect(planted.status, `the lane passed the merge base's sentences\n${tail(planted.output)}`).not.toBe(0);
    for (const word of STALE_WORDS) {
      expect(linesNaming(planted.output, STALE_SENTENCE, list[word]!), `no output line names "${STALE_SENTENCE}" with "${list[word]}", the plain word for "${word}"\n${tail(planted.output)}`).not.toEqual([]);
    }
    for (const word of UNPUSHED_WORDS) {
      expect(linesNaming(planted.output, UNPUSHED_SENTENCE, list[word]!), `no output line names "${UNPUSHED_SENTENCE}" with "${list[word]}", the plain word for "${word}"\n${tail(planted.output)}`).not.toEqual([]);
    }
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its run, and a hang fails here

  it(`${AC3}: a planted BLOCKED row whose own sentence holds "PR" fails the lane, naming the string and its plain word`, async () => {
    const list = words();
    const planted = await run(PLANT.blockedPr);
    show(PLANT.blockedPr, planted, [`DEEP_HUB_PLANT=${PLANT.blockedPr}: the BLOCKED row's own sentence is "${PR_LINE}"; on the merge base this is its lane with the same plant`]);
    expect(rowsShowing(planted.dump, 'states', 'BLOCKED', PR_LINE), `no BLOCKED row on the page shows "${PR_LINE}"; the plant was never drawn`).not.toEqual([]);
    expect(planted.status, `the lane passed a BLOCKED row saying "${PR_LINE}"\n${tail(planted.output)}`).not.toBe(0);
    expect(linesNaming(planted.output, PR_LINE, list.PR!), `no output line names "${PR_LINE}" with "${list.PR}", the plain word for "PR"\n${tail(planted.output)}`).not.toEqual([]);
  }, LANE_WAIT_MS); // deadline: one lane run builds the replica and draws its run, and a hang fails here
});
