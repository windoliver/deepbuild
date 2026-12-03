import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { once } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { test } from 'node:test';
import { alive, groupCpu, groupMembers, HELPER } from '@deepbuild/supervisor';

test('process observations preserve unknown when the OS refuses a read', async () => {
  const child = childProcess.spawn(process.execPath, ['-e', 'process.stdout.write("ready\\n"); setInterval(() => {}, 1000);'], {
    detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'exit');
  const realSpawn = childProcess.spawn;
  const kill = process.kill;
  try {
    await once(child.stdout, 'data');
    const pid = child.pid;
    assert.equal(alive(pid), true);
    childProcess.spawn = (file, args, options) => {
      if (file !== HELPER) return realSpawn(file, args, options);
      return realSpawn('/nonexistent-deep-supervisor-helper', args, options);
    };
    syncBuiltinESMExports();
    assert.equal(await groupMembers(pid), null, 'a failed listing cannot prove an empty process group');
    assert.equal(await groupCpu(pid), null, 'two missing CPU readings cannot prove inactivity');
    process.kill = (id, signal) => {
      if (id !== pid || signal !== 0) return kill(id, signal);
      throw Object.assign(new Error('observation refused'), { code: 'EACCES' });
    };
    assert.equal(alive(pid), true, 'only ESRCH proves a process gone; other errors retain it');
  } finally {
    process.kill = kill;
    childProcess.spawn = realSpawn;
    syncBuiltinESMExports();
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await exited;
  }
});
