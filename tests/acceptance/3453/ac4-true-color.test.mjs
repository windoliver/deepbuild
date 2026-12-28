import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { CRITERION, ID, TRUE_COLOR, drawnCell, removeScratch, trueColorBytes, withReplica } from './helpers.mjs';

after(removeScratch);

describe(CRITERION.ac4, () => {
  for (const theme of ['light', 'dark']) {
    test(`${ID.ac4} in ${theme}, the replica's Terminal tab draws "XY", which the program set to ${TRUE_COLOR.fg} on ${TRUE_COLOR.bg} in true color, in exactly those colors`, { timeout: 120 * 60_000 }, async () => {
      const item = await withReplica(theme, async (r) => {
        await r.write(`hello\r\n${trueColorBytes()}`);
        return r.openTerminalTab();
      });
      const problems = [0, 1].flatMap((x) => {
        const c = drawnCell(item, x, 1);
        if (!c) return [`cell (${x}, 1) "${'XY'[x]}": the tab names no colors it drew it in (its cells@1 item: ${JSON.stringify(item?.value ?? null).slice(0, 200)})`];
        return c.fg === TRUE_COLOR.fg && c.bg === TRUE_COLOR.bg ? [] : [`cell (${x}, 1) "${'XY'[x]}": sent ${TRUE_COLOR.fg} on ${TRUE_COLOR.bg}, drawn ${c.fg} on ${c.bg} in ${theme}`];
      });
      assert.deepEqual(problems, []);
    });
  }
});
