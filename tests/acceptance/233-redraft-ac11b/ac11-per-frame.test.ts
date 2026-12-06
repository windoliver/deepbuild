import { describe, expect, it } from 'vitest';
import {
  AC11, TIMEOUT, beyond, builtRelease, evalAt, expansionRows, fromHandId, mathDocument, presentedClean, ranNodes, recipeOf, runShow, scratch, show, showScenario, writtenByHand,
} from './helpers.ts';

const TIMES = [0.5, 0.55, 2.5];

describe(`${AC11} a math@1 document costs nothing per frame beyond the items it expands into`, () => {
  it(`${AC11} each frame of the math@1 axes and plot runs no node beyond those of its expansion written by hand, and a pack expanding again each frame fails naming the recipe`, () => {
    const bin = builtRelease('deep-show', 'deep-show');
    const doc = mathDocument();
    const evals = TIMES.map(evalAt);

    const mathReplies = runShow(bin, showScenario(scratch(), doc, evals));
    const rows = expansionRows(presentedClean(mathReplies[0], 'the math@1 document'));
    const hand = writtenByHand(doc, rows);
    const handReplies = runShow(bin, showScenario(scratch(), hand, evals));
    presentedClean(handReplies[0], 'its expansion written by hand');

    for (const [k, seconds] of TIMES.entries()) {
      const math = ranNodes(mathReplies[k + 1], `the math@1 document at ${seconds} s`, (id) => id);
      const byHand = ranNodes(handReplies[k + 1], `the expansion by hand at ${seconds} s`, fromHandId);
      expect(byHand.length, `the expansion by hand runs work at ${seconds} s: ${show(handReplies[k + 1])}`).toBeGreaterThan(0);
      const extra = beyond(math, byHand).map((node) => `${recipeOf(node, rows, doc)}: ${node}`);
      expect(extra, `at ${seconds} s the math@1 document ran work beyond the items it expands into, by recipe:\n  ${extra.slice(0, 40).join('\n  ')}`).toEqual([]);
    }
  }, TIMEOUT);
});
