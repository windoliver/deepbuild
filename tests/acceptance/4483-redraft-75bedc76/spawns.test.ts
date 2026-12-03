import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { alive, groupCpu, groupMembers, openUnder, processAlive } from '../../../packages/supervisor/src/index.ts';
import { table, tokenOf } from '../../../packages/supervisor/src/procs.ts';
import { REPO, freshFolder, memoryPressureThroughTheQueue, reapedPid, spawnsDuring, startSleeper, stopSleepers } from '../4483/reads.ts';
import { C1 } from './helpers.ts';

afterAll(stopSleepers);

const TOKEN = 'acceptance-4483-run-token';
const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex');
const UNDER_DENY = process.env.DEEP_4483_UNDER_DENY === '1';

describe(`${C1} the six reads answer with zero ps, lsof or sysctl spawns`, () => {
  it(`${C1} the process table, whole and for given PIDs, holds a started process with its parent and group, spawning no ps, lsof or sysctl`, async () => {
    const pid = await startSleeper();
    const whole = await spawnsDuring(() => table());
    expect(whole.forbidden).toEqual([]);
    expect(whole.value.get(pid)).toMatchObject({ pid, ppid: process.pid, pgid: pid });
    expect(whole.value.get(pid)!.start).not.toBe('');
    const given = await spawnsDuring(() => table([pid]));
    expect(given.forbidden).toEqual([]);
    expect([...given.value.keys()]).toEqual([pid]);
    expect(given.value.get(pid)!.start).toBe(whole.value.get(pid)!.start);
  });

  it(`${C1} group members name a started group's leader, spawning no ps, lsof or sysctl`, async () => {
    const pid = await startSleeper();
    const read = await spawnsDuring(() => groupMembers(pid));
    expect(read.forbidden).toEqual([]);
    expect(read.value).toEqual([pid]);
  });

  it(`${C1} group CPU reads a started group's CPU time, spawning no ps, lsof or sysctl`, async () => {
    const pid = await startSleeper();
    const read = await spawnsDuring(() => groupCpu(pid));
    expect(read.forbidden).toEqual([]);
    expect(typeof read.value).toBe('string');
    expect(read.value).not.toBe('');
  });

  it(`${C1} open-files-under-dir names a process whose working folder is under the folder, spawning no ps, lsof or sysctl`, async () => {
    const dir = freshFolder();
    try {
      const pid = await startSleeper({ cwd: dir });
      const read = await spawnsDuring(() => openUnder(dir));
      expect(read.forbidden).toEqual([]);
      expect(read.value.map((p) => p.pid)).toContain(pid);
    } finally {
      stopSleepers();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it(`${C1} the run-token read gives the SHA-256 of a process's DEEP_RUN_TOKEN and none for a process without one, spawning no ps, lsof or sysctl`, async () => {
    const holder = await startSleeper({ token: TOKEN });
    const bare = await startSleeper();
    const read = await spawnsDuring(async () => [await tokenOf(holder), await tokenOf(bare)]);
    expect(read.forbidden).toEqual([]);
    expect(read.value).toEqual([hashOf(TOKEN), null]);
  });

  it(`${C1} memory pressure, as a deep lease's wait reads it, spawns no ps, lsof or sysctl`, async () => {
    const read = await spawnsDuring(() => memoryPressureThroughTheQueue());
    expect(read.forbidden).toEqual([]);
    expect(read.value.status).toBe('waiting');
  });
});

describe(`${C1} unreadable OS errors report unknown, never empty, and only ESRCH proves absence`, () => {
  it(`${C1} another user's process (pid 1) is alive by EPERM, and a reaped one is absent by ESRCH, spawning no ps, lsof or sysctl`, async () => {
    const gone = await reapedPid();
    const read = await spawnsDuring(() => [processAlive(1), alive(1), processAlive(gone), alive(gone)]);
    expect(read.forbidden).toEqual([]);
    expect(read.value).toEqual([true, true, false, false]);
  });

  it(`${C1} pid 1's run token, which this user can't read, is unknown (undefined), never none (null)`, async () => {
    expect(await tokenOf(1)).toBeUndefined();
  });
});

describe(`${C1} the C helpers are retired`, () => {
  it(`${C1} packages/supervisor/native/helper.c and helper-linux.c are gone`, () => {
    expect(['helper.c', 'helper-linux.c'].filter((name) => existsSync(join(REPO, 'packages/supervisor/native', name)))).toEqual([]);
  });
});

const DENY = '(version 1)(allow default)(deny process-exec (literal "/bin/ps") (literal "/usr/sbin/lsof") (literal "/usr/bin/lsof") (literal "/usr/sbin/sysctl"))';

describe.skipIf(UNDER_DENY)(`${C1} no process the reads start runs ps, lsof or sysctl either`, () => {
  it(`${C1} under a macOS sandbox that refuses to exec ps, lsof and sysctl to the whole process tree, the six reads still answer`, async (ctx) => {
    if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: the whole-tree exec refusal is sandbox-exec's, which ${process.platform} has not; the in-process spawn detector above still ran`);
    const dir = mkdtempSync(join(tmpdir(), 'deep-4483-deny-'));
    try {
      const report = join(dir, 'report.json');
      const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST'))), DEEP_4483_UNDER_DENY: '1' };
      const run = await new Promise<number | null>((done) => {
        const child = spawn('/usr/bin/sandbox-exec', ['-p', DENY, process.execPath, join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', 'tests/acceptance/4483-redraft-75bedc76/spawns.test.ts', '-t', 'the six reads answer', '--reporter=json', `--outputFile.json=${report}`], { cwd: REPO, env, stdio: 'ignore' });
        child.on('exit', (code) => done(code));
      });
      expect(existsSync(report), `the denied run wrote no report (exit ${run})`).toBe(true);
      const results = (JSON.parse(readFileSync(report, 'utf8')) as { testResults: { assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] }).testResults.flatMap((file) => file.assertionResults);
      const ran = results.filter((t) => t.status !== 'skipped' && t.status !== 'pending');
      expect(ran.length, 'the denied run ran the six reads').toBe(6);
      expect(ran.filter((t) => t.status !== 'passed').map((t) => `${t.title}: ${(t.failureMessages[0] ?? '').split('\n')[0]}`)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 300_000);
});
