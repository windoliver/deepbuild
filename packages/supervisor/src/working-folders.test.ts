import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { startNow, workingFolders } from './procs.js';

const readable = process.platform === 'linux' || process.platform === 'darwin';

async function movedTo(dir: string): Promise<ChildProcess> {
  const child = spawn('/bin/sh', ['-c', `cd '${dir}' && echo moved && exec sleep 30`], { stdio: ['ignore', 'pipe', 'ignore'] });
  await once(child.stdout!, 'data');
  return child;
}

test.skipIf(!readable)('a live process tracked with its start time is read in the folder it moved to, not the one it started in', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'moved-')));
  const child = await movedTo(dir);
  try {
    const folders = await workingFolders([{ pid: child.pid!, start: startNow(child.pid!) }]);
    expect(folders.get(child.pid!)).toBe(dir);
  } finally {
    child.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
});

test.skipIf(!readable)('a pid whose start time is not the tracked one is left unread, as a reused pid would be', async () => {
  const folders = await workingFolders([{ pid: process.pid, start: 'not-its-start' }]);
  expect(folders.has(process.pid)).toBe(false);
  expect((await workingFolders([{ pid: process.pid, start: startNow(process.pid) }])).get(process.pid)).toBe(realpathSync(process.cwd()));
});

test.skipIf(!readable)('a process gone before the read is left unread', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'gone-')));
  const child = await movedTo(dir);
  const start = startNow(child.pid!);
  child.kill('SIGKILL');
  await once(child, 'exit');
  try {
    expect((await workingFolders([{ pid: child.pid!, start }])).has(child.pid!)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test.skipIf(!readable || process.getuid?.() === 0)('a process of another user, whose folder the hub may not read, is left unread', async () => {
  expect((await workingFolders([{ pid: 1, start: startNow(1) }])).has(1)).toBe(false);
});
