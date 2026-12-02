import { describe, it } from 'vitest';
import { FIRST_PAGE, LAST_PAGE, MANY, MANY_DOC, SET, manyCellReplies, manyNameOf, manyOwn } from './fixtures.ts';
import { AC, TIMEOUT, aloneProblems, boxProblems, cellsCall, failsNaming, listProblems, none, pageOf, refusalProblems, rowProblems, show, useBin, useTemp, type Page } from './helpers.ts';

const ID = AC[4];
const bin = useBin('deep-show');
const temp = useTemp();
const WHAT = 'atlas_cells of the atlas of 160 × 120 px with cells of 8 px';
const SIDE = 48;

const shownProblems = (page: Page): string[] => [...boxProblems(page, SIDE), ...rowProblems(page, MANY.perRow), ...aloneProblems(page, manyNameOf, manyOwn)];

describe(`${ID} an atlas of 160 × 120 px with cells of 8 px holds 300`, () => {
  it(`${ID} the first reply shows 0 to 255 with cells: 300 and next: 256, a second with from: 256 shows 256 to 299 with next none, and from: 300 is refused, naming 300 and the count`, () => {
    const evidence = temp();
    const [first, second, past] = manyCellReplies(bin(), evidence, [cellsCall(MANY_DOC, SET), cellsCall(MANY_DOC, SET, MANY.page), cellsCall(MANY_DOC, SET, MANY.cells)], WHAT);
    const firstPage = pageOf(first!, evidence, `${WHAT}, the first reply`);
    none([...listProblems(firstPage, FIRST_PAGE), ...shownProblems(firstPage)], `${WHAT}, the first reply`);
    const lastPage = pageOf(second!, evidence, `${WHAT}, from: 256`);
    none([...listProblems(lastPage, LAST_PAGE), ...shownProblems(lastPage)], `${WHAT}, from: 256`);
    none([
      ...refusalProblems(past!),
      ...(past!['from'] === MANY.cells ? [] : [`its from is ${show(past!['from'])}, not 300`]),
      ...(past!['cells'] === MANY.cells ? [] : [`its cells is ${show(past!['cells'])}, not the count, 300`]),
    ], `${WHAT}, from: 300 (${show(past, 600)})`);
  }, TIMEOUT);

  it(`${ID} a planted mode that reports next none on the first reply fails, naming 256`, () => {
    const what = `${WHAT}, the first reply, planted atlas_cells_next_none`;
    const evidence = temp();
    const [first] = manyCellReplies(bin(), evidence, [cellsCall(MANY_DOC, SET)], what, 'atlas_cells_next_none');
    failsNaming(listProblems(pageOf(first!, evidence, what), FIRST_PAGE), [/^next is none, not 256$/], what);
  }, TIMEOUT);
});
