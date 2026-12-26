import { spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { spentUnder } from '../src/children.js';

const path = process.env.PATH;
let child: ChildProcess | undefined;
let dir = '';
afterEach(() => {
  process.env.PATH = path;
  child?.stdin?.end();
  if (dir) rmSync(dir, { recursive: true, force: true });
});
const shell = (script: string): Promise<number> => new Promise((ready) => {
  child = spawn('/bin/sh', ['-c', script], { stdio: ['pipe', 'pipe', 'inherit'] });
  child.stdout!.once('data', () => ready(child!.pid!));
});

it.skipIf(process.platform === 'win32')("what a tree used holds its running processes' time and that of children that ended", async () => {
  const pid = await shell('echo ready; read go; i=0; while [ $i -lt 20 ]; do /bin/sh -c "j=0; while [ \\$j -lt 20000 ]; do j=\\$((j+1)); done"; i=$((i+1)); done; echo done; read end');
  const [before] = await spentUnder([pid]);
  child!.stdin!.write('go\n');
  await new Promise((done) => child!.stdout!.once('data', done));
  const [after, gone] = await spentUnder([pid, 999_999_999]);
  expect(after! - before!).toBeGreaterThan(100);
  expect(gone).toBeUndefined();
}, 60_000);

it.skipIf(process.platform === 'win32')('a process list that cannot be read says nothing of what a tree used', async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-no-ps-'));
  writeFileSync(join(dir, 'ps'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(dir, 'ps'), 0o755);
  const pid = await shell('echo ready; read end');
  await vi.waitFor(async () => expect(await spentUnder([pid])).toEqual([expect.any(Number)]));
  process.env.PATH = `${dir}${delimiter}${path}`;
  expect(await spentUnder([pid])).toEqual([undefined]);
}, 60_000);
