import { describe, test } from 'vitest';
import { AC, TIMEOUT, binOf, failsNaming, prebuild, useTemp } from './helpers.ts';
import { judgeTabsWalk, tabsCamera } from './tabs.ts';

const CRITERION = 'Planted: a scroll container that skips `follow_focus` fails criterion 1 when focusing off-screen row 50, and a tab container that still hit-tests inactive panes fails criterion 3.';

describe(`${AC[4]}: ${CRITERION}`, () => {
  prebuild();
  const temp = useTemp();

  test(`${AC[4]} a tab container that still hit-tests inactive panes (planted ui_tabs_hit_inactive_panes) fails criterion 3's tabs walk, naming the inactive pane a press in the pane area met`, () => {
    const bin = binOf();
    const evidence = temp();
    const failures = judgeTabsWalk(bin, evidence, tabsCamera(bin, evidence), 'ui_tabs_hit_inactive_panes');
    failsNaming(failures, [/a press in the pane area (hit|selected) "?pane_[a-d]"?, an inactive pane/], 'the planted ui_tabs_hit_inactive_panes');
  }, TIMEOUT);
});
