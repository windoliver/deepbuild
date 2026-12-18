import assert from 'node:assert/strict';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { ended, issuesFiled, LONG, marksOf, sandbox, savedState, show, startTick, stopGroup, testFile, until, watched } from './helpers.mjs';

const idOf = (name) => `tests/${name}.test.mjs › ${name}`;

test('#6057.bfa5954e an issue a tick filed is in its saved state while the tick still runs, and a tick stopped then files it no second time', LONG, async (t) => {
  const box = sandbox(t);
  const { hang, hung, runs } = marksOf(box);
  writeFileSync(hang, 'hang\n');
  const fx = watched(box, { 'tests/a.test.mjs': testFile('a', 'a is not ready'), 'tests/b.test.mjs': testFile('b', 'b is not ready') });
  const first = startTick(box, fx);
  let over = null;
  first.done.then((run) => { over = run; });
  await until(() => existsSync(hung) || over, 900_000);
  assert.ok(existsSync(hung) && !over, `the tick never reached its second rerun while still running\n${over ? show(over) : 'still running after 15 minutes'}`);
  const filed = issuesFiled(box);
  assert.equal(filed.length, 1, `the tick should have filed one issue before its second rerun, but filed ${filed.length}`);
  const [issue] = filed;
  const id = ['a', 'b'].map(idOf).find((one) => issue.title.includes(one) || issue.body.includes(one));
  assert.ok(id, `the issue #${issue.number} names neither test: ${issue.title}`);
  const { state, files } = savedState(box);
  assert.equal(state?.filed?.[id], issue.number, `the tick filed #${issue.number} for ${id} and runs on, but its saved state holds ${JSON.stringify(state?.filed ?? null)} as filed (state files: ${files.join(', ') || 'none'})`);
  stopGroup(first);
  await first.done;
  assert.equal(savedState(box).state?.filed?.[id], issue.number, `after the tick was stopped, its saved state no longer holds #${issue.number} for ${id}`);
  rmSync(hang, { force: true });
  rmSync(runs, { force: true });
  const second = await ended(startTick(box, fx), 1_200_000);
  const again = issuesFiled(box).filter(({ title, body }) => `${title}\n${body}`.includes(id));
  assert.equal(again.length, 1, `${id} was filed ${again.length} times: the tick after the stopped one filed it again (${again.map(({ number }) => `#${number}`).join(', ')})\n${show(second)}`);
});
