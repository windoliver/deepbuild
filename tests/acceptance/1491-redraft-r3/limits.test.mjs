import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { BASE, binaries, heapSource, removePanel, root, startHost, tag, writePanel } from '../1491/harness.mjs';

const LIMITS_LINE = 'update_budget: ms ≤ 4*, limits: {interrupt, heap: 256 MiB, stack: 1 MiB, microtasks: 100,000, pending: 1,024}';
const HEAP_CALL = '256 << 20';
const TASK_FILE = /^\d{4}-[a-z0-9][a-z0-9-]*\.json$/;

const readHere = (path) => readFileSync(join(root, path), 'utf8');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'pipe'] });

function panelTasksOf(budgets, taskTexts) {
  const tasks = [...(JSON.parse(budgets).tasks ?? []), ...taskTexts.map((text) => JSON.parse(text))];
  return Object.fromEntries(tasks.filter((task) => task.id.startsWith('panel-')).map((task) => [task.id, task]));
}

function panelTasksHere() {
  const folder = join(root, 'benchmarks/tasks');
  const names = existsSync(folder) ? readdirSync(folder).filter((name) => TASK_FILE.test(name)).sort() : [];
  return panelTasksOf(readHere('benchmarks/budgets.json'), names.map((name) => readFileSync(join(folder, name), 'utf8')));
}

function panelTasksAtBase() {
  const paths = git('ls-tree', '-r', '--name-only', BASE, '--', 'benchmarks/tasks/').split('\n').filter((path) => TASK_FILE.test(path.slice('benchmarks/tasks/'.length)));
  return panelTasksOf(git('show', `${BASE}:benchmarks/budgets.json`), paths.map((path) => git('show', `${BASE}:${path}`)));
}

function assertLimitsHeld({ design, host, tasks, baseTasks }) {
  const line = design.split('\n').find((text) => text.includes('update_budget:') && text.includes('limits: {interrupt'));
  assert.ok(design.includes(LIMITS_LINE), `the design's panel limits no longer read "${LIMITS_LINE}": ${line ?? '(no panel limits line)'}`);
  const calls = [...host.matchAll(/limit_heap\(([^)]*)\)/g)].map((match) => match[1].trim());
  assert.deepEqual(calls, [HEAP_CALL], `deep-panel-host's main.rs sets the heap as limit_heap(${calls.join('), limit_heap(') || 'nothing'}), not once as limit_heap(${HEAP_CALL})`);
  assert.ok(Object.keys(baseTasks).length > 0, `the base ${BASE} holds no panel- budget tasks`);
  assert.deepEqual(tasks, baseTasks, 'the panel- budget tasks differ from the base\'s');
}

function limitsHere() {
  return {
    design: readHere('docs/canvas-primitives.md'),
    host: readHere('crates/deep-panel-host/src/main.rs'),
    tasks: panelTasksHere(),
    baseTasks: panelTasksAtBase(),
  };
}

async function drawHeld(host, mebibytes, run) {
  const initial = `held-${tag()}`;
  const panel = writePanel(`heap${mebibytes}`, heapSource(mebibytes, initial));
  const session = await startHost(host, panel);
  try {
    await run(session, initial);
  } finally {
    session.stop();
    removePanel(panel);
  }
}

test('#1491.c5d1e5ae the design\'s limits line, the host\'s limit_heap and the panel- budget tasks are as at the base', () => {
  assertLimitsHeld(limitsHere());
});

test('#1491.c5d1e5ae a heap of 512 MiB in the design or in main.rs fails, naming the limit', () => {
  const here = limitsHere();
  assert.throws(() => assertLimitsHeld({ ...here, design: here.design.replace('heap: 256 MiB', 'heap: 512 MiB') }), /heap: 512 MiB/);
  assert.throws(() => assertLimitsHeld({ ...here, host: here.host.replace('limit_heap(256 << 20)', 'limit_heap(512 << 20)') }), /limit_heap\(512 << 20\)/);
});

test('#1491.c5d1e5ae a signal panel holding 192 MiB draws and takes a write, and one holding 320 MiB is stopped at the 256 MiB heap', { timeout: 900_000 }, async () => {
  const { host } = binaries();
  await drawHeld(host, 192, async (session, initial) => {
    const { reply } = await session.send({ cmd: 'invalidate' });
    assert.equal(typeof reply.tree, 'string', `a panel holding 192 MiB drew no tree under the 256 MiB heap: ${JSON.stringify(reply).slice(0, 400)}`);
    assert.ok(reply.tree.includes(`"${initial}"`) && reply.tree.includes('"held 24"'), `a panel holding 192 MiB drew the wrong tree: ${reply.tree.slice(0, 400)}`);
    const value = `w-${tag()}`;
    const written = await session.send({ cmd: 'write', signal: 0, value });
    assert.equal(written.reply.written, true, `a write to a panel holding 192 MiB was not answered {written: true}: ${JSON.stringify(written.reply).slice(0, 400)}`);
    const ops = written.between.filter((entry) => 'op' in entry.line).map((entry) => entry.line.op);
    assert.deepEqual(ops.map((op) => [op.prop, op.value]), [['text', value]], `a write to a panel holding 192 MiB sent ${JSON.stringify(ops).slice(0, 400)}`);
  });
  await drawHeld(host, 320, async (session) => {
    const { reply } = await session.send({ cmd: 'invalidate' });
    assert.equal(reply.tree, undefined, `a panel holding 320 MiB drew a tree past the 256 MiB heap: ${String(reply.tree).slice(0, 200)}`);
    assert.match(String(reply.error), /256 MiB/, `a panel holding 320 MiB was not stopped at the 256 MiB heap: ${JSON.stringify(reply).slice(0, 400)}`);
  });
});
