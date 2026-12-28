import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { BASE, binaries, heapSource, removePanel, root, startHost, tag, writePanel } from '../1491/harness.mjs';

const LIMITS = 'limits: {interrupt, heap: 256 MiB, stack: 1 MiB, microtasks: 100,000, pending: 1,024}';
const HEAP = 'rquickjs_jit::limit_heap(256 << 20);';
const TASK_FILE = /^\d{4}-[a-z0-9][a-z0-9-]*\.json$/;

const gitAtBase = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });

function panelTasksOf(budgets, taskTexts) {
  const tasks = [...(JSON.parse(budgets).tasks ?? []), ...taskTexts.map((text) => JSON.parse(text))];
  return Object.fromEntries(tasks.filter((task) => task.id.startsWith('panel-')).map((task) => [task.id, task]));
}

function panelTasksInTree() {
  const folder = join(root, 'benchmarks/tasks');
  const names = existsSync(folder) ? readdirSync(folder).filter((name) => TASK_FILE.test(name)).sort() : [];
  return panelTasksOf(readFileSync(join(root, 'benchmarks/budgets.json'), 'utf8'), names.map((name) => readFileSync(join(folder, name), 'utf8')));
}

function panelTasksAtBase() {
  const paths = gitAtBase('ls-tree', '-r', '--name-only', BASE, '--', 'benchmarks/tasks/').split('\n').filter((path) => TASK_FILE.test(path.slice('benchmarks/tasks/'.length))).sort();
  return panelTasksOf(gitAtBase('show', `${BASE}:benchmarks/budgets.json`), paths.map((path) => gitAtBase('show', `${BASE}:${path}`)));
}

function panelRuntimeSection(design) {
  const start = design.indexOf('#### Panel runtime and panel host');
  assert.ok(start >= 0, 'docs/canvas-primitives.md has no section "Panel runtime and panel host"');
  const end = design.indexOf('\n#### ', start + 1);
  return design.slice(start, end < 0 ? undefined : end);
}

function limitsHeld({ design, main, tasks, baseTasks }) {
  const fields = panelRuntimeSection(design).split('\n').find((line) => line.includes('update_budget:')) ?? '';
  assert.ok(fields.includes(LIMITS), `the design's panel limits no longer read ${LIMITS}: ${fields.match(/limits: \{[^}]*\}/)?.[0] ?? '(no limits)'}`);
  assert.ok(fields.includes('update_budget: ms ≤ 4*,'), `the design's panel update budget no longer reads ms ≤ 4*: ${fields.match(/update_budget: [^,]*/)?.[0] ?? '(none)'}`);
  const heaps = main.match(/\S*limit_heap\([^)]*\);/g) ?? [];
  assert.deepEqual(heaps, [HEAP], `crates/deep-panel-host/src/main.rs no longer holds the heap at ${HEAP}: ${heaps.join(' ') || '(no limit_heap)'}`);
  assert.ok(Object.keys(baseTasks).length > 0, `the base ${BASE} has no panel- budget task`);
  assert.deepEqual(Object.keys(tasks).sort(), Object.keys(baseTasks).sort(), 'the panel- budget tasks are not the ones at the base');
  for (const id of Object.keys(baseTasks)) assert.deepEqual(tasks[id], baseTasks[id], `the budget task ${id} differs from the base's`);
}

const limitsInTree = () => ({
  design: readFileSync(join(root, 'docs/canvas-primitives.md'), 'utf8'),
  main: readFileSync(join(root, 'crates/deep-panel-host/src/main.rs'), 'utf8'),
  tasks: panelTasksInTree(),
  baseTasks: panelTasksAtBase(),
});

async function heapOutcome(host, mebibytes) {
  const initial = `heap-${tag()}`;
  const panel = writePanel(`heap${mebibytes}`, heapSource(mebibytes, initial));
  let session;
  try {
    try {
      session = await startHost(host, panel);
    } catch (error) {
      return { initial, error: error.message };
    }
    const drawn = await session.send({ cmd: 'invalidate' }, 180_000).catch((error) => ({ reply: { error: error.message } }));
    if (typeof drawn.reply.tree !== 'string') return { initial, error: String(drawn.reply.error ?? JSON.stringify(drawn.reply)) };
    const written = await session.send({ cmd: 'write', signal: 0, value: `${initial}-w` }).catch((error) => ({ reply: { error: error.message } }));
    return { initial, tree: drawn.reply.tree, written: written.reply };
  } finally {
    session?.stop();
    removePanel(panel);
  }
}

test('#1491.c5d1e5ae the design\'s panel limits, the host\'s 256 MiB heap and the panel- budget tasks are as at the base', () => {
  limitsHeld(limitsInTree());
});

test('#1491.c5d1e5ae a planted heap of 512 MiB in the design or in main.rs, or a changed panel- budget task, fails naming the limit no longer held', () => {
  const held = limitsInTree();
  assert.throws(() => limitsHeld({ ...held, design: held.design.replace('heap: 256 MiB', 'heap: 512 MiB') }), /panel limits no longer read .*heap: 256 MiB.*: limits: \{interrupt, heap: 512 MiB/);
  assert.throws(() => limitsHeld({ ...held, main: held.main.replace('limit_heap(256 << 20)', 'limit_heap(512 << 20)') }), /no longer holds the heap at rquickjs_jit::limit_heap\(256 << 20\);: rquickjs_jit::limit_heap\(512 << 20\);/);
  const [id] = Object.keys(held.tasks);
  assert.throws(() => limitsHeld({ ...held, tasks: { ...held.tasks, [id]: { ...held.tasks[id], limits: { ...held.tasks[id].limits, peakBytes: 512 << 20 } } } }), new RegExp(`the budget task ${id} differs from the base's`));
});

test('#1491.c5d1e5ae a panel using a signal and holding 192 MiB draws and takes a write under the 256 MiB heap, and one holding 320 MiB is stopped by it', { timeout: 900_000 }, async () => {
  const { host } = binaries();
  const under = await heapOutcome(host, 192);
  assert.equal(under.error, undefined, `a signal panel holding 192 MiB was stopped: ${under.error?.slice(0, 600)}`);
  assert.ok(under.tree.includes('held 24') && under.tree.includes(under.initial), `the 192 MiB panel's tree doesn't show its signal and its 24 chunks: ${under.tree.slice(0, 400)}`);
  assert.equal(under.written?.written, true, `the 192 MiB panel didn't take a write: ${JSON.stringify(under.written).slice(0, 600)}`);
  const over = await heapOutcome(host, 320);
  assert.equal(over.tree, undefined, `a signal panel holding 320 MiB drew under a 256 MiB heap: ${over.tree?.slice(0, 400)}`);
  assert.match(over.error, /256 MiB/, `the 320 MiB panel was stopped, but not at the 256 MiB heap: ${over.error.slice(0, 600)}`);
});
