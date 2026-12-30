import assert from 'node:assert/strict';
import test from 'node:test';
import { bottomOf, Drive, drawnText, idsStarting, inside, overlaps, byId, tempFolder, writeTenAsks, writeTenGadgets } from './helpers.mjs';

const ID = '#2027.7a7f1329';

test(`${ID} at the reference window with ten open asks and ten gadgets, Needs you shows every ask's row and the presented card on the first screen, above every gadget`, async () => {
  const folder = tempFolder('first');
  const { file, asks } = writeTenAsks(folder);
  const gadgets = writeTenGadgets(folder);
  const drive = await Drive.start(folder);
  try {
    await drive.launch({ from: 'fixture', fixture: file, gadgets });
    await drive.waitMs(500);
    const first = await drive.see();
    assert.deepEqual([first.window.size, first.window.scale], [[1512, 982], 2], 'the replica opens at the reference window, 1512 × 982 at 2×');
    const screen = first.tree.bounds;
    const rows = asks.map((ask) => [ask, byId(first, ask.handle)]);
    for (const [ask, row] of rows) {
      assert.ok(row, `${ask.handle} has a row in Needs you`);
      assert.ok(inside(row.bounds, screen), `${ask.handle}'s row ${JSON.stringify(row.bounds)} is on the first screen ${JSON.stringify(screen)}`);
    }
    const card = idsStarting(first, 'card-option:');
    assert.deepEqual(card.map((n) => n.id).sort(), asks[0].options.map((o) => `card-option:${o}`).sort(), 'the presented card is the oldest open ask\'s, with its options');
    for (const option of card) assert.ok(inside(option.bounds, screen), `${option.id} ${JSON.stringify(option.bounds)} is on the first screen`);
    const firstRowBottom = bottomOf(rows[0][1].bounds);
    const asksAndCard = [...rows.map(([, row]) => row.bounds), ...card.map((n) => n.bounds)];
    for (const run of (first.runs ?? []).filter((r) => /^Gadget \d+$/.test(r.text.trim()))) {
      assert.ok(run.bounds[1] >= firstRowBottom, `"${run.text}" is drawn above the first ask's row`);
      assert.ok(!asksAndCard.some((b) => overlaps(b, run.bounds)), `"${run.text}" is drawn over an ask's row or the card`);
    }
    await drive.open('page/home');
    await drive.waitMs(500);
    const home = drawnText(await drive.see());
    for (let n = 1; n <= 10; n++) assert.ok(new RegExp(`Gadget ${n}\\b`).test(home), `gadget ${n} is installed and drawn in the home area: ${home.slice(0, 300)}`);
  } finally {
    await drive.stop();
  }
});
