import { describe, it } from 'vitest';
import { EIGHT_LISTED, PLAIN_SET, SET, eightCellAtlas, eightCellDocument, eightCellsShown } from './fixtures.ts';
import { AC, DOC, TIMEOUT, cellsCall, inconclusive, listProblems, namesItem, none, pageOf, putEvidence, refusalProblems, repliesOf, show, useBin, useTemp } from './helpers.ts';

const ID = AC[5];
const bin = useBin('deep-show');
const temp = useTemp();

describe(`${ID} the names a set's atlas.index gives its cells, and an item that is no atlas tile set`, () => {
  it(`${ID} a set with no index gets none for all; the names door_open and wall from a set's atlas.index are INCONCLUSIVE by design until #2387 lands, never PASS`, () => {
    const what = 'atlas_cells of the eight-cell set, which names no atlas.index';
    const page = eightCellsShown(bin(), temp(), 'packed', what);
    const named = page.cells.filter((cell) => cell.name !== null).map((cell) => `index ${cell.index}: its name is ${JSON.stringify(cell.name)}, not none`);
    none([...listProblems(page, EIGHT_LISTED), ...named], what);
    inconclusive('a set whose atlas.index names cells door_open and wall can\'t be written until #2387 lands: #2387 adds atlas.index and the form of the index it names, and this leg is INCONCLUSIVE by design until then, never PASS; it does not hold the PR open');
  }, TIMEOUT);

  it(`${ID} a request whose item is a plain mark set is refused, naming the item`, () => {
    const what = 'atlas_cells of a plain mark set';
    const evidence = temp();
    const doc = DOC(5);
    const shown = [{ doc, document: eightCellDocument('packed', putEvidence(evidence, eightCellAtlas('packed')), { plainSet: true }) }];
    const [, plain, tiles] = repliesOf(bin(), evidence, shown, [cellsCall(doc, PLAIN_SET), cellsCall(doc, SET)], what);
    none([...refusalProblems(plain!), ...(namesItem(plain!, PLAIN_SET) ? [] : [`it does not name the item ${PLAIN_SET}`])], `${what}, item: ${PLAIN_SET} (${show(plain, 600)})`);
    none(listProblems(pageOf(tiles!, evidence, `${what}: the atlas tile set beside it`), EIGHT_LISTED), `${what}: the atlas tile set beside it, item: ${SET}`);
  }, TIMEOUT);
});
