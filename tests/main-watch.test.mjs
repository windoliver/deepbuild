import { chmodSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { BROKEN_SUM, CHECKOUT, LANDINGS, LONG, OTHER, SUM_ID, agentRuns, assert, asks, created, deepCalls, dump, land, sandbox, status, tick, watched } from './acceptance/1333/helpers.mjs';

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

const BUILT = ['debug/deps/libone-0a.rlib', 'debug/incremental/one-1b/s-1/query-cache.bin', 'release/two'];
const stub = (box, name, body) => writeFileSync(join(box.dir, 'bin', name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1)).sort();

async function overLimitTick(t, stubs, before = () => {}) {
  const box = await sandbox(t), fx = watched(box);
  const first = await tick(box, fx);
  const [key] = readdirSync(join(box.home, '.deepbuild', 'main-watch'), { withFileTypes: true }).filter((entry) => entry.isDirectory());
  const target = join(key.parentPath, key.name, 'tree', 'target');
  for (const path of BUILT) {
    mkdirSync(join(target, path, '..'), { recursive: true });
    writeFileSync(join(target, path), 'built\n');
  }
  for (let k = 0; k < LANDINGS; k++) land(box, fx, { files: { '.gitignore': 'target/\n' } });
  for (const [name, body] of Object.entries(stubs(realpathSync(target)))) stub(box, name, body);
  before(target);
  const run = await tick(box, fx);
  chmodSync(target, 0o755);
  return { run, left: files(target), all: dump(box, first, run) };
}

const keeps = (seen, line) => {
  assert.equal(seen.run.status, 0, `the tick didn't end cleanly\n${seen.all}`);
  assert.ok(seen.run.stdout.includes(line), `the tick didn't say "${line}"\n${seen.all}`);
  assert.ok(seen.run.stdout.includes('landings open'), `the tick didn't run its lanes to the end\n${seen.all}`);
  assert.deepEqual(seen.left, [...BUILT].sort(), `the tick removed build output it couldn't judge\n${seen.all}`);
};
const OVER = (target) => `printf '209715200\\t%s\\n' ${JSON.stringify(target)}`;

test('a due tick that can\'t measure target/ with du removes nothing from it, and says so', LONG, async (t) => {
  keeps(await overLimitTick(t, () => ({ du: 'echo "du: stand-in failure" >&2; exit 1' })), "couldn't be measured with du, so it stays as it is");
});

test('a due tick over 100 GB whose lsof lists nothing removes nothing, and says so', LONG, async (t) => {
  keeps(await overLimitTick(t, (target) => ({ du: OVER(target), lsof: 'echo "lsof: stand-in failure" >&2; exit 1' })), "lsof couldn't list the open files, so it stays as it is");
});

test('a due tick over 100 GB whose lsof is killed partway removes nothing, and says so', LONG, async (t) => {
  keeps(await overLimitTick(t, (target) => ({ du: OVER(target), lsof: "printf 'p1\\nn/elsewhere\\n'; kill -9 $$" })), "lsof couldn't list the open files, so it stays as it is");
});

test('a due tick whose clearing of target/ throws removes nothing, says so and still runs its lanes', LONG, async (t) => {
  const seen = await overLimitTick(t, (target) => ({ du: OVER(target), lsof: `printf 'p1\\nn%s/debug/deps/libone-0a.rlib\\n' ${JSON.stringify(target)}` }), (target) => chmodSync(target, 0o300));
  keeps(seen, "wasn't cleared");
});

test('a due tick builds deep-hook in its tree before the unit lane, whose hub tests start it from target/', LONG, async (t) => {
  const box = await sandbox(t), fx = watched(box);
  stub(box, 'npm', 'exit 0');
  stub(box, 'cargo', 'case " $* " in *" build "*" -p deep-hook "*) mkdir -p target/debug && printf built > target/debug/deep-hook;; esac');
  const hookTest = "import { existsSync } from 'node:fs';\nimport { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('deep-hook is built', () => assert.ok(existsSync('target/debug/deep-hook'), 'no deep-hook is built under target/'));\n";
  land(box, fx, { files: { 'package.json': `${JSON.stringify({ name: 'watched', private: true, workspaces: [] })}\n`, '.gitignore': 'target/\nnode_modules/\n', 'tests/hook.test.mjs': hookTest } });
  const ran = await tick(box, fx), after = await status(box, fx), all = dump(box, ran);
  assert.ok(!all.includes('no deep-hook is built under target/'), `the unit lane ran with no deep-hook built\n${all}`);
  assert.equal(after.state, 'open', all);
  assert.ok(deepCalls(box).some((call) => call === 'lease -- cargo build --locked -p deep-hook'), `deep-hook wasn't built under the lease\n${all}`);
});
