import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { scan } from './procs.js';
import { markerOf, profile } from './seatbelt.js';

const commandOf = (pid: number): string => execFileSync('/bin/ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8' }).trim();

test.skipIf(process.platform !== 'darwin')('a scan finds a run by its sandbox and a command by its group, and claims no process of a sandbox that allows everything', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'scan-')));
  const id = `run:SCAN${process.pid}`;
  const start = (command: string, args: string[]) => spawn(command, args, { cwd: dir, stdio: 'ignore', detached: true });
  const forks = 'sleep 20 & /usr/bin/perl -e "setpgrp(0, 0); sleep 20" & wait';
  const boxed = start('/usr/bin/sandbox-exec', ['-p', profile(id, dir, {}), '/bin/sh', '-c', forks]);
  const open = start('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', '/bin/sleep', '20']);
  const plain = start('/bin/sh', ['-c', forks]);
  const [run, group] = [markerOf(id), `pgid:${plain.pid}`];
  try {
    await vi.waitFor(async () => {
      expect(commandOf(open.pid!)).toBe('/bin/sleep');
      const found = await scan([run, group]);
      expect(found.get(run)).toHaveLength(3);
      expect(found.get(group)).toHaveLength(2);
      expect(found.get(run)).toContain(boxed.pid);
      expect(found.get(group)).toContain(plain.pid);
      expect(found.get(run)).not.toContain(open.pid);
    }, { timeout: 15_000, interval: 200 });
  } finally {
    for (const child of [boxed, open, plain]) process.kill(-child.pid!, 'SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
