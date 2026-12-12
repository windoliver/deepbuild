import { describe, test } from 'vitest';
import { AC, TIMEOUT, binOf, none, prebuild, useTemp } from './helpers.ts';
import { judgeTabsWalk, tabsCamera } from './tabs.ts';

const CRITERION = 'A `ui.tabs@1` fixture handles add, remove, reorder, active-tab switching and out-of-range active indices without panicking, hiding all panes or delivering clicks to inactive panes.';

describe(`${AC[3]}: ${CRITERION}`, () => {
  prebuild();
  const temp = useTemp();

  test(`${AC[3]} through added, removed and reordered tabs, header presses, arrow keys and active -1, n and 64, exactly one pane shows, deep-show keeps answering and a press in the pane area meets only the shown pane`, () => {
    const bin = binOf();
    const evidence = temp();
    none(judgeTabsWalk(bin, evidence, tabsCamera(bin, evidence)), 'the tabs walk');
  }, TIMEOUT);
});
