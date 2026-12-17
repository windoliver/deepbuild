import { describe, expect, it } from 'vitest';
import { declarationFailures, failsNaming, ladderOf, listingOf, none, storedBytesFailures } from '../945/helpers.ts';
import { LINE_LIMIT, gradeFailures, lineFailures, orderFailures } from '../945/judges.ts';
import { effectsExamples, effectsRows, world } from './helpers.ts';
import { LEAST, MODULE, effectsLadderFailures } from './judges.ts';

describe(`AC1 #1071.8b4680d4 at least ${LEAST} examples in ${MODULE}, each within the ladder's rules`, () => {
  it(`AC1 #1071.8b4680d4 the installed ladder holds at least ${LEAST} examples named ${MODULE}_NN_<idea>, numbered from 01, listed in number order as examples of a module on this core`, () => {
    failsNaming(effectsLadderFailures([]), [MODULE, `fewer than ${LEAST}`], 'a ladder with no effects examples');
    failsNaming(effectsLadderFailures(['effects_01_a', 'effects_02_b', 'effects_03_c', 'logic_04_d']), [`fewer than ${LEAST}`], 'a ladder of three effects examples');
    failsNaming(effectsLadderFailures(['effects_01_a', 'effects_02_b', 'effects_03_c', 'effects_05_e']), ['effects_04_<idea>'], 'a ladder with no effects_04');
    failsNaming(effectsLadderFailures(['effects_01_a', 'effects_02_b', 'effects_03_c', 'effects_04_d', 'effects_04_e']), ['effects_04_<idea>'], 'a ladder with two effects_04');
    none(effectsLadderFailures(['effects_01_a', 'effects_02_b', 'effects_03_c', 'effects_04_d', 'effects_05_e']), 'a ladder of five effects examples');
    const rows = effectsRows();
    expect(rows.length, `the ladder lists at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(orderFailures(ladderOf(world(), 'the installed gallery').map((row) => row.name)), 'the listing\'s order');
    expect(listingOf(world(), 'the installed build').modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
  });

  it(`AC1 #1071.8b4680d4 each ${MODULE} example is one document plus at most one logic source, ${LINE_LIMIT} lines or fewer on its canonical text, listed with its computed grade, line count and hash, and declares its span, golden, end state and first-party bot`, () => {
    const examples = effectsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(examples.flatMap(storedBytesFailures), `each ${MODULE} example's stored bytes`);
    none(examples.filter((e) => e.lines > LINE_LIMIT || e.lines < 2).map((e) => `${e.name}: its document and logic source hold ${e.lines} lines on their canonical text, not from 2 to ${LINE_LIMIT}`), `each ${MODULE} example's line count`);
    const rows = effectsRows();
    none(lineFailures(rows, examples), `each ${MODULE} row's line count and hash against its stored bytes`);
    none(gradeFailures(rows, examples), `each ${MODULE} row's grade against what its stored bytes use`);
    none(examples.filter((e) => 'grade' in e.entry).map((e) => `${e.name}: its gallery entry writes a grade by hand`), 'no grade is written by hand');
    none(examples.flatMap(declarationFailures), `each ${MODULE} example's declarations`);
  });
});
