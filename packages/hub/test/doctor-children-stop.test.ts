import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, watch, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { folders, ownHub } from './own-hub.js';

const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); } catch { return false; }
  try { return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' })); } catch { return false; }
};
const started = (file: string): number[] => existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(Number) : [];

it('a hub stopped while its doctor waits on claude leaves no claude it started running', async () => {
  const [home, bin] = folders('doctor-children', 'h', 'bin');
  const root = join(home!, '.deepbuild');
  mkdirSync(root);
  const pids = join(bin!, 'claude.pids');
  writeFileSync(join(bin!, 'claude'), `#!/bin/sh\necho $$ >> ${pids}\nexec sleep 30\n`);
  chmodSync(join(bin!, 'claude'), 0o755);
  const { hub, call } = await ownHub(root, home!, { PATH: `${bin}:/usr/bin:/bin` });
  try {
    const appeared = new Promise<void>((done) => {
      const seen = () => { if (started(pids).length) { watcher.close(); done(); } };
      const watcher = watch(bin!, seen);
      seen();
    });
    await call('hub.health', {});
    await appeared;
    expect(started(pids).length, 'the doctor started the claude stand-in').toBeGreaterThan(0);
    const exited = new Promise((done) => hub.once('exit', done));
    hub.kill('SIGTERM');
    await exited;
    const left = started(pids).filter(alive);
    expect(left, `claude processes still running after the hub exited: ${left.join(', ')}`).toEqual([]);
  } finally {
    for (const pid of started(pids)) if (alive(pid)) process.kill(pid, 'SIGKILL');
  }
}, 60_000);
