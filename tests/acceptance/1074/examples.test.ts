import { describe, expect, it } from 'vitest';
import { declarationFailures, failsNaming, ladderOf, listingOf, none, storedBytesFailures } from '../945/helpers.ts';
import { LINE_LIMIT, gradeFailures, lineFailures, orderFailures } from '../945/judges.ts';
import { availableNetKinds, netExamples, netKindsOf, netRows, world } from './helpers.ts';
import { LEAST, MODULE, netLadderFailures, netUsesOf, noNetKindFailures } from './judges.ts';

describe(`AC1 #1074.e2eaefc2 at least ${LEAST} examples in ${MODULE}, each within the ladder's rules`, () => {
  it(`AC1 #1074.e2eaefc2 the installed ladder holds at least ${LEAST} examples named ${MODULE}_NN_<idea>, numbered from 01, listed in number order as examples of a module on this core, each holding an item of an available kind of ${MODULE}`, () => {
    failsNaming(netLadderFailures([]), [MODULE, `fewer than ${LEAST}`], 'a ladder with no net examples');
    failsNaming(netLadderFailures(['net_01_a', 'net_02_b', 'net_03_c', 'logic_04_d']), [`fewer than ${LEAST}`], 'a ladder of three net examples');
    failsNaming(netLadderFailures(['net_01_a', 'net_02_b', 'net_03_c', 'net_05_e']), ['net_04_<idea>'], 'a ladder with no net_04');
    failsNaming(netLadderFailures(['net_01_a', 'net_02_b', 'net_03_c', 'net_04_d', 'net_04_e']), ['net_04_<idea>'], 'a ladder with two net_04');
    none(netLadderFailures(['net_01_a', 'net_02_b', 'net_03_c', 'net_04_d', 'net_05_e']), 'a ladder of five net examples');
    failsNaming(noNetKindFailures(['net@1'], [{ name: 'net_01_a', uses: ['logic@1', 'net@1'] }, { name: 'net_02_b', uses: ['logic@1', 'rect@1'] }]), ['net_02_b', 'no item of an available kind of net'], 'a planted net example that holds no match');
    none(noNetKindFailures(['net@1'], [{ name: 'net_01_a', uses: ['logic@1', 'net@1'] }]), 'a planted net example that holds a match');

    const rows = netRows();
    expect(rows.length, `the ladder lists at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(orderFailures(ladderOf(world(), 'the installed gallery').map((row) => row.name)), 'the listing\'s order');
    expect(listingOf(world(), 'the installed build').modules, `${MODULE} is a canvas module on this core's digest`).toContain(MODULE);
    const available = availableNetKinds(netKindsOf(world(), 'the build as shipped'));
    expect(available.length, `this core lists available kinds of ${MODULE}`).toBeGreaterThan(0);
    none(noNetKindFailures(available, netExamples().map((e) => ({ name: e.name, uses: netUsesOf(e.document) }))), `each ${MODULE} example's document, against the available kinds of ${MODULE}`);
  });

  it(`AC1 #1074.e2eaefc2 each ${MODULE} example is one document plus at most one logic source, ${LINE_LIMIT} lines or fewer on its canonical text, listed with its computed grade, line count and hash, and declares its span, golden, end state and first-party bot`, () => {
    const examples = netExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    none(examples.flatMap(storedBytesFailures), `each ${MODULE} example's stored bytes`);
    none(examples.filter((e) => e.lines > LINE_LIMIT || e.lines < 2).map((e) => `${e.name}: its document and logic source hold ${e.lines} lines on their canonical text, not from 2 to ${LINE_LIMIT}`), `each ${MODULE} example's line count`);
    const rows = netRows();
    none(lineFailures(rows, examples), `each ${MODULE} row's line count and hash against its stored bytes`);
    none(gradeFailures(rows, examples), `each ${MODULE} row's grade against what its stored bytes use`);
    none(examples.filter((e) => 'grade' in e.entry).map((e) => `${e.name}: its gallery entry writes a grade by hand`), 'no grade is written by hand');
    none(examples.flatMap(declarationFailures), `each ${MODULE} example's declarations`);
  });
});
