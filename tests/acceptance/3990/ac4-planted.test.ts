import { describe, it } from 'vitest';
import { rowFiftyFailures, tabsFailures } from './criteria.ts';
import { AC, TIMEOUT, binOf, failsNaming, prebuild, useTemp } from './helpers.ts';

prebuild();
const temp = useTemp();

describe(`${AC[4]} the planted wrong programs fail their criteria`, () => {
  it(`${AC[4]} a scroll container that skips follow_focus fails criterion 1 when keys and the d-pad focus off-screen row 50`, () => {
    const bin = binOf();
    failsNaming(rowFiftyFailures(bin, temp(), 'keys', 'ui_skips_follow_focus'), [/focusing row 50 the offset is/, /isn't shown whole/], 'ui_skips_follow_focus by keys');
    failsNaming(rowFiftyFailures(bin, temp(), 'pad', 'ui_skips_follow_focus'), [/d-pad down focusing row 50 the offset is/, /isn't shown whole/], 'ui_skips_follow_focus by the d-pad');
  }, TIMEOUT);

  it(`${AC[4]} a tab container that still hit-tests inactive panes fails criterion 3`, () => {
    failsNaming(tabsFailures(binOf(), temp(), 'ui_tabs_hit_inactive_panes'), [/a press in the pane area met "p[34]", not the shown pane p[12]/], 'ui_tabs_hit_inactive_panes');
  }, TIMEOUT);
});
