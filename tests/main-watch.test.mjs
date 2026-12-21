import { readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { BROKEN_SUM, CHECKOUT, LONG, OTHER, SUM_ID, agentRuns, assert, asks, created, deepCalls, dump, land, sandbox, status, tick, watched } from './acceptance/1333/helpers.mjs';

const OTHER_ID = `tests/other.test.mjs › ${OTHER}`;
const reds = (box) => created(box).filter(({ title }) => /^Main is red/.test(title));

test('failures with no landing to blame share one issue, one attempt and one ask, each naming them all', LONG, async (t) => {
  const box = await sandbox(t), fx = watched(box);
  land(box, fx, { files: { 'lib/sum.mjs': BROKEN_SUM, 'lib/double.mjs': 'export const double = (n) => n * 3;\n' } });
  const ran = [await tick(box, fx), await tick(box, fx)];
  const after = await status(box, fx), all = dump(box, ...ran);
  assert.deepEqual([reds(box).length, agentRuns(box).length, asks(box).length], [1, 1, 1], `issues, attempts and asks for two old failures\n${all}`);
  for (const text of [reds(box)[0].body, agentRuns(box)[0].args.join(' '), asks(box)[0].body, after.line]) for (const id of [SUM_ID, OTHER_ID]) assert.ok(text.includes(id), `${id} isn't named in: ${text}\n${all}`);
  assert.equal(after.state, 'paused', all);
});

test('lint findings share each repeat of the lint lane', LONG, async (t) => {
  const box = await sandbox(t), fx = watched(box), names = ['one', 'two', 'three'];
  symlinkSync(join(CHECKOUT, 'node_modules'), join(box.dir, 'node_modules'));
  const failures = Object.fromEntries(names.map((name) => [`tests/${name}.test.mjs › ${name}`, 'names no issue']));
  land(box, fx, { files: { 'scripts/known-failures.json': `${JSON.stringify({ failures, lint: {}, timing: [], skips: [] }, null, 2)}\n` } });
  const ran = await tick(box, fx), after = await status(box, fx), all = dump(box, ran);
  for (const name of names) assert.ok(after.line.includes(`tests/${name}.test.mjs › ${name}`), `the watch didn't read ${name} as a finding of its own\n${all}`);
  assert.deepEqual({ lints: deepCalls(box).filter((call) => call.includes('known-failures-check.mjs')).length, reds: reds(box).length }, { lints: 5, reds: 1 }, all);
});

test('a tick gives its lane runs a timed wait of 5 minutes', LONG, async (t) => {
  const box = await sandbox(t), fx = watched(box), given = join(box.dir, 'given.jsonl');
  const recorder = `import { appendFileSync } from 'node:fs';
import { runLanes as real } from ${JSON.stringify(new URL('../scripts/lanes.mjs', import.meta.url).href)};
export const runLanes = (lanes, options) => { appendFileSync(${JSON.stringify(given)}, JSON.stringify(options.timedWait ?? null) + '\\n'); return real(lanes, options); };
`;
  land(box, fx, { files: { 'scripts/lanes.mjs': `${readFileSync(join(fx.work, 'scripts/lanes.mjs'), 'utf8')}${recorder}` } });
  const ran = await tick(box, fx);
  const waits = readFileSync(given, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.ok(waits.length && waits.every((wait) => wait === 5), `the tick's lane runs were given ${JSON.stringify(waits)}\n${dump(box, ran)}`);
});
