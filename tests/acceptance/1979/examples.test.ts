import { describe, expect, it } from 'vitest';
import { declarationFailures, failsNaming, ladderOf, listingOf, none, storedBytesFailures } from '../945/helpers.ts';
import { LINE_LIMIT, gradeFailures, lineFailures, orderFailures } from '../945/judges.ts';
import { availableCellsKinds, cellsExamples, cellsKindsOf, cellsRows, world } from './helpers.ts';
import { LEAST, MODULE, cellsLadderFailures, cellsUsesOf, noCellsKindFailures } from './judges.ts';

describe(`AC1 #1979.27ce26d3 at least ${LEAST} examples in ${MODULE}, each within the ladder's rules`, () => {
  it(`AC1 #1979.27ce26d3 the installed ladder holds at least ${LEAST} examples named ${MODULE}_NN_<idea>, numbered from 01, listed in number order as examples of a module on this core, each drawing a ${MODULE} item`, () => {
    failsNaming(cellsLadderFailures([]), [MODULE, `fewer than ${LEAST}`], 'a ladder with no cells examples');
    failsNaming(cellsLadderFailures(['cells_01_a', 'cells_02_b', 'cells_03_c', 'logic_04_d']), [`fewer than ${LEAST}`], 'a ladder of three cells examples');
    failsNaming(cellsLadderFailures(['cells_01_a', 'cells_02_b', 'cells_03_c', 'cells_05_e']), ['cells_04_<idea>'], 'a ladder with no cells_04');
    failsNaming(cellsLadderFailures(['cells_01_a', 'cells_02_b', 'cells_03_c', 'cells_04_d', 'cells_04_e']), ['cells_04_<idea>'], 'a ladder with two cells_04');
    none(cellsLadderFailures(['cells_01_a', 'cells_02_b', 'cells_03_c', 'cells_04_d', 'cells_05_e']), 'a ladder of five cells examples');
    failsNaming(noCellsKindFailures(['cells@1'], [{ name: 'cells_01_a', uses: ['cells@1', 'logic@1'] }, { name: 'cells_02_b', uses: ['logic@1', 'rect@1'] }]), ['cells_02_b', 'no item of an available kind of cells'], 'a planted cells example that draws no cell grid');
    none(noCellsKindFailures(['cells@1'], [{ name: 'cells_01_a', uses: ['cells@1', 'logic@1'] }]), 'a planted cells example that draws a cell grid');

    const rows = cellsRows();
    expect(rows.length, `the ladder lists at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const all = ladderOf(world(), 'the installed gallery');
    none(orderFailures(all.map((row) => row.name)), 'the listing\'s order');
    const { modules } = listingOf(world(), 'the installed build');
    expect(modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const available = availableCellsKinds(cellsKindsOf(world(), 'the build as shipped'));
    expect(available.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    none(noCellsKindFailures(available, cellsExamples().map((e) => ({ name: e.name, uses: cellsUsesOf(e.document) }))), `each ${MODULE} example's document, against the available kinds of ${MODULE}`);
  });

  it(`AC1 #1979.27ce26d3 each ${MODULE} example is one document plus at most one logic source, ${LINE_LIMIT} lines or fewer on its canonical text, listed with its computed grade, line count and hash`, () => {
    const examples = cellsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(examples.flatMap(storedBytesFailures), `each ${MODULE} example's stored bytes`);
    none(examples.filter((e) => e.lines > LINE_LIMIT || e.lines < 2).map((e) => `${e.name}: its document and logic source hold ${e.lines} lines on their canonical text, not from 2 to ${LINE_LIMIT}`), `each ${MODULE} example's line count`);
    const rows = cellsRows();
    none(lineFailures(rows, examples), `each ${MODULE} row's line count and hash against its stored bytes`);
    none(gradeFailures(rows, examples), `each ${MODULE} row's grade against what its stored bytes use`);
    none(examples.filter((e) => 'grade' in e.entry).map((e) => `${e.name}: its gallery entry writes a grade by hand`), 'no grade is written by hand');
  });

  it(`AC1 #1979.27ce26d3 each ${MODULE} example declares its span of at least 600 steps, its golden, its end state over its own names and a first-party bot of its own`, () => {
    const examples = cellsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(examples.flatMap(declarationFailures), `each ${MODULE} example's declarations`);
  });
});
