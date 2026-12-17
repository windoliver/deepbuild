import { describe, expect, it } from 'vitest';
import { declarationFailures, failsNaming, ladderOf, listingOf, none, storedBytesFailures } from '../945/helpers.ts';
import { LINE_LIMIT, gradeFailures, lineFailures, orderFailures } from '../945/judges.ts';
import { availableScene3dKinds, scene3dExamples, scene3dKindsOf, scene3dRows, world } from './helpers.ts';
import { LEAST, MODULE, noScene3dKindFailures, scene3dLadderFailures, scene3dUsesOf } from './judges.ts';

describe(`AC1 #1077.ecc1bf8b at least ${LEAST} examples in ${MODULE}, each within the ladder's rules`, () => {
  it(`AC1 #1077.ecc1bf8b the installed ladder holds at least ${LEAST} examples named ${MODULE}_NN_<idea>, numbered from 01, listed in number order as examples of a module on this core, each holding an item of an available kind of ${MODULE}`, () => {
    failsNaming(scene3dLadderFailures([]), [MODULE, `fewer than ${LEAST}`], 'a ladder with no scene3d examples');
    failsNaming(scene3dLadderFailures(['scene3d_01_a', 'scene3d_02_b', 'scene3d_03_c', 'logic_04_d']), [`fewer than ${LEAST}`], 'a ladder of three scene3d examples');
    failsNaming(scene3dLadderFailures(['scene3d_01_a', 'scene3d_02_b', 'scene3d_03_c', 'scene3d_05_e']), ['scene3d_04_<idea>'], 'a ladder with no scene3d_04');
    failsNaming(scene3dLadderFailures(['scene3d_01_a', 'scene3d_02_b', 'scene3d_03_c', 'scene3d_04_d', 'scene3d_04_e']), ['scene3d_04_<idea>'], 'a ladder with two scene3d_04');
    none(scene3dLadderFailures(['scene3d_01_a', 'scene3d_02_b', 'scene3d_03_c', 'scene3d_04_d', 'scene3d_05_e']), 'a ladder of five scene3d examples');
    failsNaming(noScene3dKindFailures(['mark.box@1', 'sky@1'], [{ name: 'scene3d_01_a', uses: ['logic@1', 'mark.box@1'] }, { name: 'scene3d_02_b', uses: ['logic@1', 'rect@1'] }]), ['scene3d_02_b', 'no item of an available kind of scene3d'], 'a planted scene3d example that holds no scene3d item');
    none(noScene3dKindFailures(['mark.box@1', 'sky@1'], [{ name: 'scene3d_01_a', uses: ['logic@1', 'sky@1'] }]), 'a planted scene3d example that holds a scene3d item');

    const rows = scene3dRows();
    expect(rows.length, `the ladder lists at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(orderFailures(ladderOf(world(), 'the installed gallery').map((row) => row.name)), 'the listing\'s order');
    expect(listingOf(world(), 'the installed build').modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const available = availableScene3dKinds(scene3dKindsOf(world(), 'the build as shipped'));
    expect(available.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    none(noScene3dKindFailures(available, scene3dExamples().map((e) => ({ name: e.name, uses: scene3dUsesOf(e.document) }))), `each ${MODULE} example's document, against the available kinds of ${MODULE}`);
  });

  it(`AC1 #1077.ecc1bf8b each ${MODULE} example is one document plus at most one logic source, ${LINE_LIMIT} lines or fewer on its canonical text, listed with its computed grade, line count and hash, and declares its span, golden, end state and first-party bot`, () => {
    const examples = scene3dExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(examples.flatMap(storedBytesFailures), `each ${MODULE} example's stored bytes`);
    none(examples.filter((e) => e.lines > LINE_LIMIT || e.lines < 2).map((e) => `${e.name}: its document and logic source hold ${e.lines} lines on their canonical text, not from 2 to ${LINE_LIMIT}`), `each ${MODULE} example's line count`);
    const rows = scene3dRows();
    none(lineFailures(rows, examples), `each ${MODULE} row's line count and hash against its stored bytes`);
    none(gradeFailures(rows, examples), `each ${MODULE} row's grade against what its stored bytes use`);
    none(examples.filter((e) => 'grade' in e.entry).map((e) => `${e.name}: its gallery entry writes a grade by hand`), 'no grade is written by hand');
    none(examples.flatMap(declarationFailures), `each ${MODULE} example's declarations`);
  });
});
