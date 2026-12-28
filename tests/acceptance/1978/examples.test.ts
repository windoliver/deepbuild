import { describe, expect, it } from 'vitest';
import { declarationFailures, failsNaming, ladderOf, listingOf, none, storedBytesFailures } from '../945/helpers.ts';
import { LINE_LIMIT, gradeFailures, lineFailures, orderFailures } from '../945/judges.ts';
import { dataExamples, dataRows, world } from './helpers.ts';
import { LEAST, MODULE, dataLadderFailures } from './judges.ts';

describe(`AC1 #1978.b1284ad8 at least ${LEAST} examples in ${MODULE}, each within the ladder's rules`, () => {
  it(`AC1 #1978.b1284ad8 the installed ladder holds at least ${LEAST} examples named ${MODULE}_NN_<idea>, numbered from 01, listed in number order as examples of a module on this core`, () => {
    failsNaming(dataLadderFailures([]), [MODULE, `fewer than ${LEAST}`], 'a ladder with no data examples');
    failsNaming(dataLadderFailures(['data_01_a', 'data_02_b', 'data_03_c', 'logic_04_d']), [`fewer than ${LEAST}`], 'a ladder of three input examples');
    failsNaming(dataLadderFailures(['data_01_a', 'data_02_b', 'data_03_c', 'data_05_e']), ['data_04_<idea>'], 'a ladder with no data_04');
    failsNaming(dataLadderFailures(['data_01_a', 'data_02_b', 'data_03_c', 'data_04_d', 'data_04_e']), ['data_04_<idea>'], 'a ladder with two data_04');
    none(dataLadderFailures(['data_01_a', 'data_02_b', 'data_03_c', 'data_04_d', 'data_05_e']), 'a ladder of five input examples');
    const rows = dataRows();
    expect(rows.length, `the ladder lists at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const all = ladderOf(world(), 'the installed gallery');
    none(orderFailures(all.map((row) => row.name)), 'the listing\'s order');
    const { modules } = listingOf(world(), 'the installed build');
    expect(modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
  });

  it(`AC1 #1978.b1284ad8 each ${MODULE} example is one document plus at most one logic source, ${LINE_LIMIT} lines or fewer on its canonical text, listed with its computed grade, line count and hash`, () => {
    const examples = dataExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(examples.flatMap(storedBytesFailures), `each ${MODULE} example's stored bytes`);
    none(examples.filter((e) => e.lines > LINE_LIMIT || e.lines < 2).map((e) => `${e.name}: its document and logic source hold ${e.lines} lines on their canonical text, not from 2 to ${LINE_LIMIT}`), `each ${MODULE} example's line count`);
    const rows = dataRows();
    none(lineFailures(rows, examples), `each ${MODULE} row's line count and hash against its stored bytes`);
    none(gradeFailures(rows, examples), `each ${MODULE} row's grade against what its stored bytes use`);
    none(examples.filter((e) => 'grade' in e.entry).map((e) => `${e.name}: its gallery entry writes a grade by hand`), 'no grade is written by hand');
  });

  it(`AC1 #1978.b1284ad8 each ${MODULE} example declares its span of at least 600 steps, its golden, its end state over its own names and a first-party bot of its own`, () => {
    const examples = dataExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(examples.flatMap(declarationFailures), `each ${MODULE} example's declarations`);
  });
});
