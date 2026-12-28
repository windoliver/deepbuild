import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { BASE, binaries, heapSource, removePanel, root, startHost, tag, writePanel } from './harness.mjs';

const LIMITS = 'update_budget: ms ≤ 4*, limits: {interrupt, heap: 256 MiB, stack: 1 MiB, microtasks: 100,000, pending: 1,024}';

const atBase = (path) => execFileSync('git', ['show', `${BASE}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
const here = (path) => readFileSync(join(root, path), 'utf8');
const panelTasks = (text) => JSON.parse(text).tasks.filter((task) => /^panel-/.test(task.id));
const SOURCES = ['docs/canvas-primitives.md', 'crates/deep-panel-host/src/main.rs', 'benchmarks/budgets.json'];

function limitsAreTheBase([design, main, budgets]) {
  assert.ok(design.includes(LIMITS), `docs/canvas-primitives.md no longer holds ${LIMITS}`);
  assert.ok(main.includes('rquickjs_jit::limit_heap(256 << 20);'), 'the panel host no longer limits its heap to 256 MiB');
  assert.deepEqual(panelTasks(budgets), panelTasks(atBase('benchmarks/budgets.json')), 'a panel- task in benchmarks/budgets.json changed');
}

test('#1491.c5d1e5ae the design\'s panel budget and limits, the host\'s heap limit and the panel budget tasks are as the base has them', () => {
  limitsAreTheBase(SOURCES.map(here));
});

test('#1491.c5d1e5ae a planted change that raises the heap to 512 MiB, in the design or the host, fails', () => {
  const [design, main, budgets] = SOURCES.map(here);
  assert.throws(() => limitsAreTheBase([design.replace('heap: 256 MiB', 'heap: 512 MiB'), main, budgets]), /no longer holds/);
  assert.throws(() => limitsAreTheBase([design, main.replace('limit_heap(256 << 20)', 'limit_heap(512 << 20)'), budgets]), /no longer limits its heap/);
});

async function heapReply(host, mebibytes, value) {
  const panel = writePanel('heavy', heapSource(mebibytes, `l-${tag()}`));
  const session = await startHost(host, panel);
  try {
    const drawn = await session.send({ cmd: 'invalidate' }, 300_000);
    const written = await session.send({ cmd: 'write', signal: 0, value }, 300_000);
    return { drawn: drawn.reply, written: written.reply, ops: written.between.filter((entry) => 'op' in entry.line).map((entry) => entry.line.op) };
  } finally {
    session.stop();
    removePanel(panel);
  }
}

test('#1491.c5d1e5ae a panel holding 192 MiB still draws and takes a write under the 256 MiB heap, and one holding 320 MiB is stopped by it', { timeout: 900_000 }, async () => {
  const { host } = binaries();
  const value = `w-${tag()}`;
  const under = await heapReply(host, 192, value);
  assert.equal(typeof under.drawn.tree, 'string', `a panel holding 192 MiB drew no tree: ${JSON.stringify(under.drawn).slice(0, 400)}`);
  assert.equal(under.written.written, true, `a write to a panel holding 192 MiB was not answered {written: true}: ${JSON.stringify(under.written).slice(0, 400)}`);
  assert.equal(under.ops.length, 1);
  assert.equal(under.ops[0].value, value);
  const over = await heapReply(host, 320, value);
  assert.match(String(over.drawn.error ?? ''), /256 MiB/, `a panel holding 320 MiB was not stopped by the 256 MiB heap: ${JSON.stringify(over.drawn).slice(0, 400)}`);
});
