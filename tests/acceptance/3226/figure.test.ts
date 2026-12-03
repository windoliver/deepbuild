import { describe, expect, it } from 'vitest';
import { FIGURE_CHECK, FIGURE_ON_MERGE_BASE, TIMEOUT, audited, figureSideBySide, issueKeys, useBuild, useFolders } from './helpers.ts';

const ID = '#3226.62a68078';
const bin = useBuild();
const folder = useFolders();

describe(`${ID} a figure's parts hold each other in any direction`, () => {
  it(`${ID} a figure whose parts touch only side to side raises the issues it raises on the merge base, compared as lists`, () => {
    const row = audited(bin(), folder(), { doc: figureSideBySide(), check: FIGURE_CHECK }, 'the figure side by side');
    expect(issueKeys(row), 'the figure raises the merge base list').toEqual(FIGURE_ON_MERGE_BASE);
  }, TIMEOUT);
});
