import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { box, endsOnceThere, grants, logged, plantLock, psStart, run, until } from './throttle-sandbox.mjs';

const state = (pid) => spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();

async function unreapedChild(sandbox) {
  const script = "const c = require('node:child_process').spawn('/usr/bin/true'); require('node:fs').writeFileSync(process.argv[1], String(c.pid)); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);";
  const mark = join(sandbox.dir, 'zombie.pid');
  const parent = spawn(process.execPath, ['-e', script, mark], { stdio: 'ignore' });
  sandbox.started.push(parent);
  assert.ok(await until(() => existsSync(mark) && readFileSync(mark, 'utf8'), 10_000), 'the parent never named its child');
  const pid = Number(readFileSync(mark, 'utf8'));
  assert.ok(await until(() => state(pid).startsWith('Z'), 60_000), `child ${pid} never became a zombie: ${state(pid)}`);
  return { pid, start: psStart(pid) };
}

test('an admitted build whose command ends while the table lock names an exited, unreaped process exits with its command and gives its grant back', async (t) => {
  const sandbox = box(t);
  const go = join(sandbox.dir, 'go');
  const build = run(sandbox, ['build', '--stall', '30', '--', process.execPath, '-e', endsOnceThere(go, 30_000)]);
  assert.ok(await until(() => logged(sandbox).some((line) => line.event === 'turn'), 60_000), `the build never took its turn:\n${build.out()}`);
  const zombie = await unreapedChild(sandbox);
  await plantLock(sandbox, zombie);
  writeFileSync(go, '');
  const ended = await until(() => build.status !== null, 60_000);
  assert.ok(ended, `the build's throttle was still running 60 s after its command ended, the lock naming exited process ${zombie.pid} (${state(zombie.pid)}):\n${build.out()}`);
  assert.equal(build.status, 0, build.out());
  assert.deepEqual(grants(sandbox), [], 'the build left its grant or turn in the table');
});

test('a grant whose holder exited and was never reaped is released as its holder gone at the next request', async (t) => {
  const sandbox = box(t);
  const zombie = await unreapedChild(sandbox);
  const held = { id: 'deadbeefdeadbeef', class: 'test', pid: zombie.pid, start: zombie.start, nested: false, window: false, index: 1, at: Date.now(), run: true, used: 0, one: true };
  writeFileSync(join(sandbox.table, 'table.json'), JSON.stringify({ grants: [held, { id: 'feedfacefeedface', class: 'turn', run: held.id, pid: zombie.pid, start: zombie.start, nested: true, at: Date.now(), lent: 0 }], requests: [], seq: 1 }));
  const request = run(sandbox, ['build', '--wait', '10', '--', '/usr/bin/true']);
  assert.ok(await until(() => request.status !== null, 60_000), `the request never ended:\n${request.out()}`);
  assert.equal(request.status, 0, request.out());
  const released = logged(sandbox).filter((line) => line.event === 'released' && line.reason === 'holder gone').map((line) => line.id).sort();
  assert.deepEqual(released, ['deadbeefdeadbeef', 'feedfacefeedface'], `the exited holder's grants were not released as gone:\n${JSON.stringify(logged(sandbox), null, 1)}`);
});

test('an admitted build whose own command takes the table lock and exits holding it, while the build waits on that lock, still exits and gives its grant back', async (t) => {
  const sandbox = box(t);
  const lock = join(sandbox.table, 'table.lock');
  const holder = "const fs = require('node:fs'); const start = require('node:child_process').spawnSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } }).stdout.trim(); const plant = () => { try { fs.writeFileSync(process.argv[1], JSON.stringify({ pid: process.pid, start }), { flag: 'wx' }); setTimeout(() => process.exit(0), 3000); } catch { setTimeout(plant, 20); } }; plant();";
  const build = run(sandbox, ['build', '--stall', '30', '--', process.execPath, '-e', holder, lock]);
  const ended = await until(() => build.status !== null, 60_000);
  assert.ok(ended, `the build's throttle was still running 60 s after it started, its own exited command named by the lock:\n${build.out()}\n${JSON.stringify(logged(sandbox))}`);
  assert.equal(build.status, 0, build.out());
  assert.deepEqual(grants(sandbox), [], 'the build left its grant or turn in the table');
});
