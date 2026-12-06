import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { groupCpu, groupMembers, memoryPressure, openUnder, processAlive } from '../../../packages/supervisor/src/index.ts';
import { FORK_DENIED, REPO, builtHelper, forkUnderLimit, hexOf, serve, sha256, startHolder } from './helpers.ts';

const childProcess = createRequire(import.meta.url)('node:child_process') as Record<string, unknown>;
const STARTERS = ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync', 'fork'];

function recordStarts(): { started: string[][]; stop(): void } {
  const started: string[][] = [];
  const kept = STARTERS.map((name) => [name, childProcess[name] as (...args: unknown[]) => unknown] as const);
  for (const [name, real] of kept) {
    childProcess[name] = (...args: unknown[]) => {
      started.push([String(args[0]), ...(Array.isArray(args[1]) ? args[1].map(String) : [])]);
      return real(...args);
    };
  }
  syncBuiltinESMExports();
  return {
    started,
    stop: () => {
      for (const [name, real] of kept) childProcess[name] = real;
      syncBuiltinESMExports();
    },
  };
}

const settled = <T>(read: Promise<T>): Promise<T | string> => read.catch((error: unknown) => `failed: ${String(error)}`);

it('AC1 #4483.0b77cdca: the process table, group members, group CPU, open files under a folder, run token and memory pressure read right with no ps, lsof or sysctl spawned, helper.c and helper-linux.c are retired, and an unreadable read is unknown, never empty', async () => {
  const helper = builtHelper();
  expect(forkUnderLimit(), 'a process under ulimit -u 1 cannot start another, so a read that spawns one fails').toBe('denied');
  const holder = await startHolder();
  try {
    const native = serve('/bin/bash', [...FORK_DENIED, helper, 'serve']);
    const answers: Record<string, string[]> = {};
    try {
      for (const line of ['table', `table ${holder.pid}`, `members ${holder.pid}`, `cpu ${holder.pid}`, `open ${process.pid} ${hexOf(holder.dir)}`, `token ${holder.pid}`, 'pressure', 'token 1']) answers[line] = await native.ask(line);
    } finally {
      native.close();
    }
    const row = [String(holder.pid), String(process.pid), String(holder.pid)];
    expect(answers['table']!.map((line) => line.split('\t').slice(0, 3)).filter(([pid]) => pid === row[0]), 'the whole table, read by a helper that cannot spawn').toEqual([row]);
    expect(answers[`table ${holder.pid}`]!.map((line) => line.split('\t').slice(0, 3)), 'one process of the table').toEqual([row]);
    expect(answers[`members ${holder.pid}`], 'the group members').toEqual([String(holder.pid)]);
    expect(answers[`cpu ${holder.pid}`], 'the group CPU in nanoseconds').toEqual([expect.stringMatching(/^\d+$/)]);
    expect(answers[`open ${process.pid} ${hexOf(holder.dir)}`]!.map((line) => line.split('\t')[0]), 'the processes holding a file open under the folder').toContain(String(holder.pid));
    expect(answers[`token ${holder.pid}`], 'the run token, as its hash').toEqual([`P ${sha256(holder.token)}`]);
    expect(answers['pressure'], 'the memory pressure').toEqual([expect.stringMatching(/^(normal|warn|critical)$/)]);
    expect(answers['token 1'], "process 1's environment can't be read, so its run token is unknown, never none").toEqual(['U']);

    const starts = recordStarts();
    const read: unknown[] = [];
    try {
      read.push(await settled(groupMembers(holder.pid)), await settled(groupCpu(holder.pid)), await settled(openUnder(holder.dir).then((open) => open.map(({ pid }) => pid))), await settled(memoryPressure()));
    } finally {
      starts.stop();
    }
    expect(read, 'the public reads of group members, group CPU, open files under the folder and memory pressure').toEqual([[holder.pid], expect.stringMatching(/^\d+$/), expect.arrayContaining([holder.pid]), expect.stringMatching(/^(normal|warn|critical)$/)]);
    expect(starts.started.filter(([file, ...args]) => !(file === helper && args.join(' ') === 'serve')), 'every process the public reads started other than the one long-lived helper').toEqual([]);
  } finally {
    holder.stop();
  }

  const gone = spawnSync('/bin/sh', ['-c', 'exit 0']).pid;
  expect([processAlive(1), processAlive(gone)], 'process 1 answers EPERM, which is alive; only ESRCH proves a process gone').toEqual([true, false]);
  expect(['helper.c', 'helper-linux.c'].filter((name) => existsSync(join(REPO, 'packages', 'supervisor', 'native', name))), 'the C helpers left in packages/supervisor/native').toEqual([]);
}, 120_000);
