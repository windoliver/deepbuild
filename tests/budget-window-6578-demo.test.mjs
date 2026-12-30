import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { dump, ended, fixture, hold, holder, logLines, openWindow, sandbox, until } from './acceptance/1116/helpers.mjs';

const BUSY_CORES = `import os from 'node:os';
import { syncBuiltinESMExports } from 'node:module';
const read = os.cpus;
os.cpus = () => read().map((cpu) => ({ ...cpu, times: { user: Date.now(), nice: 0, sys: 0, irq: 0, idle: 0 } }));
syncBuiltinESMExports();
`;
const IDLE_CORES = `import os from 'node:os';
import { syncBuiltinESMExports } from 'node:module';
const read = os.cpus;
os.cpus = () => read().map((cpu) => ({ ...cpu, times: { user: 0, nice: 0, sys: 0, irq: 0, idle: Date.now() } }));
syncBuiltinESMExports();
`;
function idleCores(box) {
  const file = join(box.dir, 'idle-cores.mjs');
  writeFileSync(file, IDLE_CORES);
  box.env.NODE_OPTIONS += ` --import=${file}`;
}
function busyCores(box) {
  const file = join(box.dir, 'busy-cores.mjs');
  writeFileSync(file, BUSY_CORES);
  box.env.NODE_OPTIONS += ` --import=${file}`;
}

test('on every core busy, the fixed test of a build whose grant wait is shorter than the window', { timeout: 600_000 }, async (t) => {
  const box = sandbox(t);
  busyCores(box);
  idleCores(box);
  const repo = fixture(box);
  writeFileSync(repo.window, 'setTimeout(() => {}, 15_000);\n');
  const window = openWindow(box, repo);
  assert.ok(await until(() => logLines(box).some(({ event }) => event === 'window-open'), 120_000), `no window-open within 120 s\n${dump(box)}`);
  const build = hold(box, repo, 'build', 0.02, { name: 'short' });
  const run = await ended(window, 120_000);
  const asked = await ended(build, 60_000);
  const close = Date.parse(logLines(box).find(({ event }) => event === 'window-close').at);
  assert.ok(holder(box, 'short', 'start')?.t > close, `the wait ran out inside the window, or the build ran in it\n${dump(box, run, asked)}`);
  assert.equal(asked.status, 0, dump(box, run, asked));
});

test('on the machine\'s own cores, the fixed test of a build whose grant wait is shorter than the window', { timeout: 600_000 }, async (t) => {
  const box = sandbox(t);
  idleCores(box);
  const repo = fixture(box);
  writeFileSync(repo.window, 'setTimeout(() => {}, 15_000);\n');
  const window = openWindow(box, repo);
  assert.ok(await until(() => logLines(box).some(({ event }) => event === 'window-open'), 120_000), `no window-open within 120 s\n${dump(box)}`);
  const build = hold(box, repo, 'build', 0.02, { name: 'short' });
  const run = await ended(window, 120_000);
  const asked = await ended(build, 60_000);
  const close = Date.parse(logLines(box).find(({ event }) => event === 'window-close').at);
  assert.ok(holder(box, 'short', 'start')?.t > close, `the wait ran out inside the window, or the build ran in it\n${dump(box, run, asked)}`);
  assert.equal(asked.status, 0, dump(box, run, asked));
});
