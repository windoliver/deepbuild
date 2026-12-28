import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const LANE = fileURLToPath(new URL('../scripts/import-lane.mjs', import.meta.url));

const IMPORTER_THAT_LEAVES_A_PROCESS_ON_ITS_OUTPUT = `#!${process.execPath}
const { spawn } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const { createInterface } = require('node:readline');
const left = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: ['ignore', 'inherit', 'ignore'] });
writeFileSync(process.env.LEFT_PID, String(left.pid));
left.unref();
createInterface({ input: process.stdin })
  .on('line', () => process.stdout.write(JSON.stringify({ importer: { name: 'stub', version: '1' }, runner: 'r', options: [] }) + '\\n'))
  .on('close', () => process.exit(0));
`;

function pidIn(file) {
  try { return Number(readFileSync(file, 'utf8')) || 0; } catch { return 0; }
}

function alive(pid) {
  try { return pid > 0 && process.kill(pid, 0); } catch { return false; }
}

test('a process the importer left on its output does not hold the lane after the importer exits', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'import-lane-'));
  const importer = join(folder, 'importer');
  const leftPid = join(folder, 'left.pid');
  const suite = join(folder, 'suite.json');
  writeFileSync(importer, IMPORTER_THAT_LEAVES_A_PROCESS_ON_ITS_OUTPUT);
  chmodSync(importer, 0o755);
  writeFileSync(suite, JSON.stringify({ fixtures: [{ name: 'f' }], lanes: { import: { importer } } }));
  const lane = spawn(process.execPath, [LANE], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, LEFT_PID: leftPid } });
  t.after(() => {
    lane.kill('SIGKILL');
    if (alive(pidIn(leftPid))) process.kill(pidIn(leftPid), 'SIGKILL');
    rmSync(folder, { recursive: true, force: true });
  });
  let printed = '';
  lane.stdout.on('data', (chunk) => { printed += chunk; });
  lane.stdin.end(`${JSON.stringify({ suite, store: join(folder, 'store'), fixture: 'f' })}\n`);
  const exit = await once(lane, 'close', { signal: AbortSignal.timeout(30_000) }).then(([code]) => code, () => null);
  assert.equal(exit, 0, 'the lane is still running 30 s after its only request, though its importer exited when its input closed');
  assert.ok(alive(pidIn(leftPid)), 'the importer left no live process on its output, so nothing could have held the lane');
  assert.equal(JSON.parse(printed.split('\n')[0]).verdict, 'BLOCKED');
});
