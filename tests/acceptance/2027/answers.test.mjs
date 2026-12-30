import assert from 'node:assert/strict';
import { join, relative } from 'node:path';
import test from 'node:test';
import { actionKey, byId, Drive, drawnText, ROOT, tempFolder, VIEWS, writeTenAsks } from './helpers.mjs';

const ID = '#2027.1b44116e';
const HOLD_STILL = 'Hold still';

const optionBounds = async (drive, id) => byId(await drive.see(), id)?.bounds ?? null;

test(`${ID} in the replica at the reference window, ten fixture asks are answered in turn by click and by the next-ask key, an early click writes nothing and says to hold still, the card never moves and no answer lands off the card pressed`, async () => {
  const nextAsk = actionKey('Next ask');
  assert.ok(nextAsk, 'the action table names the key that walks to the next ask');
  const folder = tempFolder('turns');
  const { file, asks } = writeTenAsks(folder);
  const drive = await Drive.start(folder);
  try {
    await drive.launch({ from: 'fixture', fixture: file, focused: true });
    for (const [at, ask] of asks.entries()) {
      const option = `card-option:${ask.options[0]}`;
      const presented = await optionBounds(drive, option);
      assert.ok(presented, `ask ${at + 1}, ${ask.handle}, is presented on its card`);
      const before = (await drive.answers()).length;
      await drive.click(option);
      const early = await drive.see();
      assert.equal((await drive.answers()).length, before, `a click on ${ask.handle}'s card before it armed writes no answer`);
      assert.ok(drawnText(early).includes(HOLD_STILL), `a click before ${ask.handle}'s card armed shows the hold-still note`);
      await drive.waitMs(700);
      assert.deepEqual(await optionBounds(drive, option), presented, `${ask.handle}'s presented card has not moved`);
      const next = asks[at + 1];
      if (next) {
        await drive.drag(next.handle, option);
        assert.equal((await drive.answers()).length, before, `a press on ${next.handle}'s row released on ${ask.handle}'s card writes no answer`);
        assert.deepEqual(await optionBounds(drive, option), presented, `${ask.handle}'s presented card has not moved`);
        await drive.waitMs(700);
      }
      await drive.click(option);
      const answered = await drive.answers();
      assert.equal(answered.length, before + 1, `a click on ${ask.handle}'s armed card writes one answer`);
      assert.ok(JSON.stringify(answered.at(-1)).includes(ask.handle.slice(4)) && JSON.stringify(answered.at(-1)).includes(ask.options[0]), `the answer written is ${ask.handle}'s, with ${ask.options[0]}`);
      if (next) {
        await drive.press(nextAsk);
        await drive.waitMs(100);
      }
    }
    assert.equal((await drive.answers()).length, 10, 'all ten fixture asks are answered, one answer each');
  } finally {
    await drive.stop();
  }
});

for (const view of ['answers-from-own-button', 'moves-card']) {
  test(`${ID} planted: ${view}, a view that ${view === 'moves-card' ? 'moves a presented card' : 'draws its own answer button'}, fails the headless check, naming the view`, async () => {
    const folder = tempFolder('check');
    const { file } = writeTenAsks(folder);
    const dir = join(VIEWS, view);
    const drive = await Drive.start(folder);
    try {
      const reply = await drive.uiCheck({ panel: dir, changed: [relative(ROOT, join(dir, 'main.js'))], fixture: file });
      assert.equal(reply.claim, 'FAIL', `the headless check fails ${view}: ${JSON.stringify(reply.findings ?? []).slice(0, 600)}`);
      const audit = view === 'moves-card' ? 'card-moved' : 'answer-outside-card';
      assert.ok((reply.findings ?? []).some((f) => f.view === view && f.audit === audit), `a finding ${audit} names ${view}: ${JSON.stringify(reply.findings ?? []).slice(0, 600)}`);
    } finally {
      await drive.stop();
    }
  });
}
