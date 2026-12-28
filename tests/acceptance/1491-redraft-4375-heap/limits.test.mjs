import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { excerpt, heapSource, removePanel, root, serveCheck, showsText, tag, writePanel } from './harness.mjs';

const BASE = 'ebd6c3edf7369aa18b9ef4215ec4387420135ec3';
const LIMITS = 'limits: {interrupt, heap: 256 MiB, stack: 1 MiB, microtasks: 100,000, pending: 1,024}';
const BUDGET = 'update_budget: ms ≤ 4*,';
const TASK_FILE = /^\d{4}-[a-z0-9][a-z0-9-]*\.json$/;

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });

function panelTasksOf(budgets, taskTexts) {
  const tasks = [...(JSON.parse(budgets).tasks ?? []), ...taskTexts.map((text) => JSON.parse(text))];
  return Object.fromEntries(tasks.filter((task) => String(task?.id).startsWith('panel-')).map((task) => [task.id, task]));
}

function panelTasksInTree() {
  const folder = join(root, 'benchmarks/tasks');
  const names = existsSync(folder) ? readdirSync(folder).filter((name) => TASK_FILE.test(name)).sort() : [];
  return panelTasksOf(readFileSync(join(root, 'benchmarks/budgets.json'), 'utf8'), names.map((name) => readFileSync(join(folder, name), 'utf8')));
}

function panelTasksAtBase() {
  const paths = git('ls-tree', '-r', '--name-only', BASE, '--', 'benchmarks/tasks/').split('\n').filter((path) => TASK_FILE.test(path.slice('benchmarks/tasks/'.length))).sort();
  return panelTasksOf(git('show', `${BASE}:benchmarks/budgets.json`), paths.map((path) => git('show', `${BASE}:${path}`)));
}

function panelFieldsLine(design) {
  return String(design).split('\n').find((line) => line.includes('update_budget:') && line.includes('limits: {')) ?? '';
}

function limitsHeld({ design, tasks, baseTasks }) {
  const fields = panelFieldsLine(design);
  assert.ok(fields.includes(LIMITS), `the design's panel limits no longer read ${LIMITS}: ${fields.match(/limits: \{[^}]*\}/)?.[0] ?? '(no limits)'}`);
  assert.ok(fields.includes(BUDGET), `the design's panel update budget no longer reads ms ≤ 4*: ${fields.match(/update_budget: [^,]*/)?.[0] ?? '(none)'}`);
  assert.ok(Object.keys(baseTasks).length > 0, `the base ${BASE} has no panel- budget task`);
  assert.deepEqual(Object.keys(tasks).sort(), Object.keys(baseTasks).sort(), 'the panel- budget tasks are not the ones at the base');
  for (const id of Object.keys(baseTasks)) assert.deepEqual(tasks[id], baseTasks[id], `the budget task ${id} differs from the base's`);
}

const limitsInTree = () => ({
  design: readFileSync(join(root, 'docs/canvas-primitives.md'), 'utf8'),
  tasks: panelTasksInTree(),
  baseTasks: panelTasksAtBase(),
});

test('#1491.c5d1e5ae the design\'s panel update budget and limits and the panel- budget tasks are as at the base', () => {
  limitsHeld(limitsInTree());
});

test('#1491.c5d1e5ae a planted heap of 512 MiB or budget of 8 ms in the design, or a changed panel- budget task, fails naming the limit no longer held', () => {
  const held = limitsInTree();
  assert.throws(() => limitsHeld({ ...held, design: held.design.replace('heap: 256 MiB', 'heap: 512 MiB') }), /panel limits no longer read .*: limits: \{interrupt, heap: 512 MiB/);
  assert.throws(() => limitsHeld({ ...held, design: held.design.replace('update_budget: ms ≤ 4*', 'update_budget: ms ≤ 8*') }), /update budget no longer reads ms ≤ 4\*: update_budget: ms ≤ 8\*/);
  const [id] = Object.keys(held.tasks);
  assert.throws(() => limitsHeld({ ...held, tasks: { ...held.tasks, [id]: { ...held.tasks[id], limits: { ...held.tasks[id]?.limits, peakBytes: 512 << 20 } } } }), new RegExp(`the budget task ${id} differs from the base's`));
});

async function heapOutcome(mebibytes) {
  const initial = `heap-${tag()}`;
  const panel = writePanel(`heap${mebibytes}`, heapSource(mebibytes, initial));
  const check = serveCheck(panel);
  try {
    await check.ready();
    const drawn = await check.send({ cmd: 'invalidate' }, 300_000);
    if (!drawn?.tree) return { initial, error: String(drawn?.error ?? `no tree and no error: ${excerpt(drawn)} ${check.stderr().trim().slice(-600)}`) };
    const written = await check.send({ cmd: 'write', signal: 0, value: `${initial}-w` }, 300_000);
    const shown = await check.send({ cmd: 'shown' });
    return { initial, tree: drawn.tree, written, shown: shown?.tree };
  } finally {
    await check.finish();
    removePanel(panel);
  }
}

function heapJudged({ under, over }) {
  assert.equal(under.error, undefined, `a signal panel holding 192 MiB was stopped: ${String(under.error).slice(0, 600)}`);
  assert.ok(showsText(under.tree, 'held 24') && showsText(under.tree, under.initial), `the 192 MiB panel's tree doesn't show its signal and its 24 chunks: ${excerpt(under.tree)}`);
  assert.equal(under.written?.written, true, `the 192 MiB panel didn't take a write: ${excerpt(under.written, 600)}`);
  assert.ok(showsText(under.shown, `${under.initial}-w`), `the 192 MiB panel doesn't show the written value: ${excerpt(under.shown)}`);
  assert.equal(over.tree, undefined, `a signal panel holding 320 MiB drew under a 256 MiB heap: ${excerpt(over.tree)}`);
  assert.ok(/256 MiB/.test(String(over.error)), `the 320 MiB panel was stopped, but not at the 256 MiB heap: ${String(over.error).slice(0, 600)}`);
}

const text = (value, key) => ({ kind: 'text', key, text: value, children: [] });
const drawnTree = (initial) => ({ kind: 'div', key: 'root', children: [text(initial, 'label'), text('held 24', 'held')] });

function correctOutcomes() {
  const initial = 'heap-planted';
  return {
    under: { initial, tree: drawnTree(initial), written: { written: true, ops: [{ key: 'label', prop: 'text', value: `${initial}-w` }] }, shown: drawnTree(`${initial}-w`) },
    over: { initial: 'heap-over', error: 'the panel heap limit of 256 MiB stopped the update' },
  };
}

test('#1491.c5d1e5ae in the app\'s own process a panel using a signal and holding 192 MiB draws and takes a write under the 256 MiB heap, and one holding 320 MiB is stopped by it', { timeout: 900_000 }, async () => {
  const under = await heapOutcome(192);
  const over = await heapOutcome(320);
  heapJudged({ under, over });
});

test('#1491.c5d1e5ae a planted 320 MiB panel that draws, a stop naming 512 MiB, a stopped 192 MiB panel, or a write not taken or not shown fails naming what is wrong', () => {
  const good = correctOutcomes();
  heapJudged(good);
  assert.throws(() => heapJudged({ ...good, over: { initial: 'heap-over', tree: drawnTree('heap-over') } }), /a signal panel holding 320 MiB drew under a 256 MiB heap/);
  assert.throws(() => heapJudged({ ...good, over: { initial: 'heap-over', error: 'the panel heap limit of 512 MiB stopped the update' } }), /stopped, but not at the 256 MiB heap: .*512 MiB/);
  assert.throws(() => heapJudged({ ...good, over: { initial: 'heap-over' } }), /stopped, but not at the 256 MiB heap: undefined/);
  assert.throws(() => heapJudged({ ...good, under: { initial: good.under.initial, error: 'the panel heap limit of 256 MiB stopped the update' } }), /a signal panel holding 192 MiB was stopped: .*256 MiB/);
  assert.throws(() => heapJudged({ ...good, under: { ...good.under, tree: drawnTree('heap-other') } }), /doesn't show its signal and its 24 chunks/);
  assert.throws(() => heapJudged({ ...good, under: { ...good.under, written: null } }), /didn't take a write: null/);
  assert.throws(() => heapJudged({ ...good, under: { ...good.under, shown: drawnTree(good.under.initial) } }), /doesn't show the written value/);
  assert.throws(() => heapJudged({ ...good, under: { ...good.under, shown: undefined } }), /doesn't show the written value: undefined/);
});
