import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const throttle = fileURLToPath(new URL('../scripts/throttle.mjs', import.meta.url));

const HANGS = `import child from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { basename } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
const { HOME: home, T_HANGS: hangs, T_DIR: dir } = process.env;
const user = os.userInfo();
os.userInfo = () => ({ ...user, homedir: home });
const run = child.spawnSync;
child.spawnSync = (command, args, options) => {
  if (basename(command) !== hangs) return run(command, args, options);
  const mark = dir + (fs.existsSync(home + '/.deepbuild/throttle/table.lock') ? '/hung-inside' : '/hung-outside');
  if (fs.existsSync(mark)) return run(command, args, options);
  fs.writeFileSync(mark, '');
  return run('/bin/sleep', ['90'], options);
};
syncBuiltinESMExports();
`;

function machine(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-throttle-hung-')));
  const home = join(dir, 'home'), table = join(home, '.deepbuild', 'throttle');
  mkdirSync(table, { recursive: true });
  writeFileSync(join(dir, 'hangs.mjs'), HANGS);
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  return { dir, home, table };
}

async function asks({ dir, home }, hangs) {
  const env = { ...process.env, HOME: home, T_DIR: dir, T_HANGS: hangs };
  for (const key of ['DEEP_THROTTLE', 'DEEP_THROTTLE_RUN', 'DEEP_THROTTLE_TABLE', 'DEEP_THROTTLE_READINGS', 'DEEP_WINDOW']) delete env[key];
  const child = spawn(process.execPath, ['--import', join(dir, 'hangs.mjs'), throttle, 'test', '--wait', '5', '--', '/bin/echo', 'the command ran'], { env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000, killSignal: 'SIGKILL' });
  let out = '';
  child.stdout.on('data', (data) => (out += data));
  child.stderr.on('data', (data) => (out += data));
  const [status, signal] = await once(child, 'close');
  return { ended: status ?? signal, out };
}

function servedAfterHanging({ dir, table }, { ended, out }) {
  assert.ok(existsSync(join(dir, 'hung-inside')), `no reading hung while the table was locked:\n${out}`);
  assert.equal(ended, 0, `the request ended ${ended}, not with its command:\n${out}`);
  assert.match(out, /the command ran/);
  assert.ok(!existsSync(join(table, 'table.lock')), 'the table was left locked');
  assert.deepEqual(JSON.parse(readFileSync(join(table, 'table.json'), 'utf8')).grants, []);
}

test('a memory reading that hangs, before the table is locked and again inside the lock, is ended and the request is still granted', { skip: process.platform !== 'darwin' && 'only the Mac reads its memory with sysctl' }, async (t) => {
  const box = machine(t);
  const run = await asks(box, 'sysctl');
  assert.ok(existsSync(join(box.dir, 'hung-outside')), run.out);
  servedAfterHanging(box, run);
  const granted = readFileSync(join(box.table, 'log'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)).find((line) => line.event === 'granted');
  assert.ok(granted.readings.memory > 0, JSON.stringify(granted));
});

test('a process listing that hangs while the table is locked is ended and the waiting request is still granted', async (t) => {
  const box = machine(t);
  const holder = spawn('/bin/sleep', ['15'], { stdio: 'ignore' });
  t.after(() => holder.kill('SIGKILL'));
  const start = spawnSync('ps', ['-o', 'lstart=', '-p', String(holder.pid)], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } }).stdout.trim();
  writeFileSync(join(box.table, 'table.json'), JSON.stringify({ grants: [{ id: 'deadbeefdeadbeef', class: 'timed', pid: holder.pid, start, nested: false, window: false, at: Date.now() }], requests: [], seq: 1 }));
  servedAfterHanging(box, await asks(box, 'ps'));
});
