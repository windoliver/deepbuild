import { describe, expect, it } from 'vitest';
import { declarationFailures, failsNaming, ladderOf, none, storedBytesFailures } from '../945/helpers.ts';
import { LINE_LIMIT, gradeFailures, lineFailures, orderFailures } from '../945/judges.ts';
import { skinExamples, skinRows, storedModel, world } from './helpers.ts';
import { LEAST, MODULE, noSkinFailures, skinLadderFailures } from './judges.ts';
import { EVERY_FEATURE, changedAt, plantedModels } from './planted.ts';

describe(`AC1 #1078.ac05bff8 at least ${LEAST} examples in ${MODULE}, each drawing a skinned mesh within the ladder's rules`, () => {
  it(`AC1 #1078.ac05bff8 the installed ladder holds at least ${LEAST} examples named ${MODULE}_NN_<idea>, numbered from 01, in number order, each drawing a mesh.asset@1 whose stored file is skinned`, () => {
    failsNaming(skinLadderFailures(['skin_01_a', 'skin_02_b', 'skin_03_c', 'logic_04_d']), [`fewer than ${LEAST}`], 'a ladder of three skin examples');
    failsNaming(skinLadderFailures(['skin_01_a', 'skin_02_b', 'skin_03_c', 'skin_05_e']), ['skin_04_<idea>'], 'a ladder with no skin_04');
    none(skinLadderFailures(['skin_01_a', 'skin_02_b', 'skin_03_c', 'skin_04_d', 'skin_05_e']), 'a ladder of five skin examples');
    const planted = (document: typeof EVERY_FEATURE): string[] => noSkinFailures([{ name: 'skin_01_a', document }], plantedModels);
    none(planted(EVERY_FEATURE), 'a planted example that draws a skinned mesh');
    failsNaming(planted(changedAt(EVERY_FEATURE, 'items/walker/visible', false)), ['skin_01_a', 'no skinned mesh.asset@1'], 'a planted example whose one skinned mesh is hidden');
    failsNaming(planted(changedAt(EVERY_FEATURE, 'items/walker/params/sha256', 'b'.repeat(64))), ['skin_01_a', 'no skinned mesh.asset@1'], 'a planted example whose mesh has no skin');

    expect(skinRows().length, `the ladder lists at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(orderFailures(ladderOf(world(), 'the installed gallery').map((row) => row.name)), 'the listing\'s order');
    none(noSkinFailures(skinExamples(), storedModel), `each ${MODULE} example's document`);
  });

  it(`AC1 #1078.ac05bff8 each ${MODULE} example is one document plus at most one logic source, ${LINE_LIMIT} lines or fewer on its canonical text, listed with its computed grade, line count and hash, and declares its span, golden, end state and first-party bot`, () => {
    const examples = skinExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(examples.flatMap(storedBytesFailures), `each ${MODULE} example's stored bytes`);
    none(examples.filter((e) => e.lines > LINE_LIMIT || e.lines < 2).map((e) => `${e.name}: its document and logic source hold ${e.lines} lines on their canonical text, not from 2 to ${LINE_LIMIT}`), `each ${MODULE} example's line count`);
    const rows = skinRows();
    none(lineFailures(rows, examples), `each ${MODULE} row's line count and hash against its stored bytes`);
    none(gradeFailures(rows, examples), `each ${MODULE} row's grade against what its stored bytes use`);
    none(examples.filter((e) => 'grade' in e.entry).map((e) => `${e.name}: its gallery entry writes a grade by hand`), 'no grade is written by hand');
    none(examples.flatMap(declarationFailures), `each ${MODULE} example's declarations`);
  });
});
