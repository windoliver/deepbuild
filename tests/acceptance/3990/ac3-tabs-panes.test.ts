import { describe, it } from 'vitest';
import { tabsFailures } from './criteria.ts';
import { AC, TIMEOUT, binOf, none, prebuild, useTemp } from './helpers.ts';

prebuild();
const temp = useTemp();

describe(`${AC[3]} a ui.tabs@1 over stacked panes`, () => {
  it(`${AC[3]} through add, remove, reorder, header, key and active switches and active -1 and n, exactly one pane shows, deep-show answers and a press in the pane area meets only the shown pane`, () => {
    none(tabsFailures(binOf(), temp()), 'the tabs, step by step');
  }, TIMEOUT);
});
