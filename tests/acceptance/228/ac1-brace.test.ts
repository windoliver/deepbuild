import { describe, expect, it } from 'vitest';
import {
  AC, DEFAULTS, FORMULA_KEYS, SAME_U, TERM, TOLERANCE_U, braceFailures, braceJudgeFailsItsPlants, bracedTerm, boxed, expectBox, expectClean, farthest,
  fixtureBytes, fl, fmt, geometry, none, outlineOf, partBox, play, putStore, rampAt, right, sameOutline, termBox, tightBox, useRender,
  type Box, type BraceReading, type BraceSpec, type JsonObject,
} from './helpers.ts';

const bins = useRender();
const SPEC: BraceSpec = { side: 'down', gap: 6, labelGap: 4 };
const src = (): string => putStore(bins.dir(), fixtureBytes('pythagoras.svg'));

function readAt(doc: JsonObject, seconds: number): { reading: BraceReading; term: Box } {
  const t = fl(seconds);
  const [brace, leg, formula] = geometry(bins.debug(), bins.dir(), [{ doc, item: 'brace', t }, { doc, item: 'leg', t }, { doc, item: 'formula', t }]);
  const term = termBox(rampAt(FORMULA_KEYS, seconds));
  expectBox(partBox(formula!, TERM), term, SAME_U, `the box of formula#${TERM} at ${seconds} s`);
  return { reading: { outline: outlineOf(brace!), label: boxed(leg!) }, term };
}
const labelPastTip = (r: BraceReading): number => r.label![0] - farthest(r.outline, [0, 1]).across;

describe(`${AC[1]} a brace under a formula's part, at rest and while the formula moves`, () => {
  it(`${AC[1]} a brace under part #t-a_5e2 with gap 6 spans that part's box width within 0.5 u, its tip on the box's centre x within 0.5 u, its label's top 4 u below the tip`, () => {
    braceJudgeFailsItsPlants();
    const doc = bracedTerm(src());
    expectClean(bins.debug(), [doc], bins.dir());
    const { reading, term } = readAt(doc, 0);
    none(braceFailures(reading, term, SPEC, 'at rest'), `the brace under formula#${TERM}, whose box is [${term.map(fmt).join(', ')}]`);
  });

  it(`${AC[1]} when the formula moves 100 u right over 1 s, the brace is in the same relation within 0.5 u at 0.5 s`, () => {
    braceJudgeFailsItsPlants();
    const doc = bracedTerm(src());
    expectClean(bins.debug(), [doc], bins.dir());
    const rest = readAt(doc, 0);
    const half = readAt(doc, 0.5);
    expect(half.term[0] - rest.term[0], 'the fixture has the term 50 u to the right at 0.5 s').toBe(50);
    none(braceFailures(half.reading, half.term, SPEC, 'at 0.5 s'), `the brace under formula#${TERM} at 0.5 s, where the part's box is [${half.term.map(fmt).join(', ')}]`);
    expect(Math.abs(labelPastTip(half.reading) - labelPastTip(rest.reading)), 'the label sits across the tip at 0.5 s as it does at rest').toBeLessThanOrEqual(TOLERANCE_U);
  });
});

describe('Fields `around`: its defaults, and what it can never read', () => {
  it('Fields `around`: side = down, gap = 6, sharpness = 2 and label_gap = 4 when the document leaves them out', () => {
    braceJudgeFailsItsPlants();
    const spelled = bracedTerm(src(), { side: DEFAULTS.side, gap: DEFAULTS.gap, sharpness: DEFAULTS.sharpness, label_gap: DEFAULTS.labelGap }, 'brace-defaults-spelled');
    const bare = bracedTerm(src(), {}, 'brace-defaults-left-out');
    expectClean(bins.debug(), [spelled, bare], bins.dir());
    const [a, b] = [readAt(spelled, 0), readAt(bare, 0)];
    none(braceFailures(b.reading, b.term, { side: DEFAULTS.side, gap: DEFAULTS.gap, labelGap: DEFAULTS.labelGap }, 'with every default'), 'a brace with only its target, its shape and its label');
    expect(sameOutline(a.reading.outline, b.reading.outline), 'the brace with its defaults spelled out draws the outline of the one that leaves them out').toBe(true);
    expectBox(b.reading.label!, a.reading.label!, SAME_U, 'the label of the brace that leaves its defaults out');
  });

  it('It can never: Read a target\'s earlier frame: in one play, each frame\'s brace spans the part where that frame has it', () => {
    braceJudgeFailsItsPlants();
    const doc = bracedTerm(src());
    expectClean(bins.debug(), [doc], bins.dir());
    const seconds = [0, 0.25, 0.5, 0.75, 1];
    const frames = play(bins.debug(), bins.dir(), doc, 'brace', seconds.map(fl));
    const failures = frames.flatMap((f, k) => {
      const drawn = tightBox(f.outline);
      const term = termBox(rampAt(FORMULA_KEYS, seconds[k]!));
      const off = Math.abs(drawn[0] - term[0]) > TOLERANCE_U || Math.abs(right(drawn) - right(term)) > TOLERANCE_U;
      return off ? [`frame ${k} at ${seconds[k]} s: the brace spans x ${fmt(drawn[0])} to ${fmt(right(drawn))}, the part x ${fmt(term[0])} to ${fmt(right(term))}`] : [];
    });
    none(failures, 'the brace in a play of the formula moving 100 u right over 1 s');
  });
});
