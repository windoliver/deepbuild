import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC1, REPO, TIMEOUT, builtHelper, hex, processHoldingFileOpen, scratchDir, serveHelper } from './helpers.ts';

const NO_PS_LSOF_SYSCTL = '(version 1)(allow default)(deny process-exec (regex #"/(ps|lsof|sysctl)$"))';
const TOOL_PATHS = ['/bin/ps', '/usr/bin/ps', '/bin/lsof', '/usr/bin/lsof', '/usr/sbin/lsof', '/bin/sysctl', '/sbin/sysctl', '/usr/bin/sysctl', '/usr/sbin/sysctl'];
const TOKEN = 'deep-4483-run-token';

function bwrapAvailable(): boolean {
  return spawnSync('bwrap', ['--version'], { stdio: 'ignore' }).status === 0;
}

function withPsLsofSysctlRefused(argv: readonly string[]): string[] {
  if (process.platform === 'darwin') return ['/usr/bin/sandbox-exec', '-p', NO_PS_LSOF_SYSCTL, ...argv];
  const tools = [...new Set(TOOL_PATHS.filter((path) => existsSync(path)).map((path) => realpathSync(path)))];
  return ['bwrap', '--dev-bind', '/', '/', ...tools.flatMap((path) => ['--ro-bind', '/dev/null', path]), ...argv];
}

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

describe(`${AC1} the supervisor's reads need no ps, lsof or sysctl process`, () => {
  it(`${AC1}: process table, group members, group CPU, open files under a folder, run token and memory pressure answer truly while ps, lsof and sysctl can't start`, async (ctx) => {
    if (process.platform !== 'darwin' && process.platform !== 'linux') ctx.skip(`INCONCLUSIVE: the criterion holds on macOS and Linux, and this is ${process.platform}`);
    if (process.platform === 'linux' && !bwrapAvailable()) ctx.skip('BLOCKED: no bwrap on PATH, so ps, lsof and sysctl cannot be made unable to start');
    const [wrapper, ...probe] = withPsLsofSysctlRefused(['/bin/sh', '-c', 'ps -A >/dev/null 2>&1 || lsof -v >/dev/null 2>&1 || sysctl -a >/dev/null 2>&1']);
    const refusedPs = spawnSync(wrapper!, probe);
    expect(refusedPs.status, 'ps, lsof and sysctl all fail to start under the wrapper the helper runs in').not.toBe(0);
    const helper = builtHelper();
    const dir = scratchDir();
    const holder = await processHoldingFileOpen(join(dir, 'held.txt'), { ...process.env, DEEP_RUN_TOKEN: TOKEN });
    const untokened = { ...process.env };
    delete untokened['DEEP_RUN_TOKEN'];
    const bare = await processHoldingFileOpen(join(dir, 'bare.txt'), untokened);
    const serve = serveHelper(withPsLsofSysctlRefused([helper, 'serve']));
    const table = await serve.ask('table');
    const rows = table.slice(1).map((line) => line.split('\t'));
    const holderRow = rows.find(([pid]) => pid === String(holder.pid));
    const read = {
      tableAnswered: table[0]?.startsWith('OK ') ?? false,
      tableHasThisProcess: rows.some(([pid]) => pid === String(process.pid)),
      holderParentAndGroup: holderRow?.slice(1, 3),
      members: await serve.ask(`members ${holder.pid}`),
      cpuIsOneTime: /^OK 1,\d+$/.test((await serve.ask(`cpu ${holder.pid}`)).join(',')),
      openUnderDir: (await serve.ask(`open ${process.pid} ${hex(dir)}`)).slice(1).map((line) => Number(line.split('\t')[0])).sort((a, b) => a - b),
      tokenOfHolder: await serve.ask(`token ${holder.pid}`),
      tokenOfBare: await serve.ask(`token ${bare.pid}`),
      pressureIsALevel: /^OK 1,(normal|warn|critical)$/.test((await serve.ask('pressure')).join(',')),
    };
    serve.close();
    expect(read).toEqual({
      tableAnswered: true,
      tableHasThisProcess: true,
      holderParentAndGroup: [String(process.pid), String(holder.pid)],
      members: ['OK 1', String(holder.pid)],
      cpuIsOneTime: true,
      openUnderDir: [holder.pid, bare.pid].sort((a, b) => a - b),
      tokenOfHolder: ['OK 1', `P ${sha256(TOKEN)}`],
      tokenOfBare: ['OK 1', 'N'],
      pressureIsALevel: true,
    });
  }, TIMEOUT);

  it(`${AC1}: helper.c and helper-linux.c are retired, and a process whose environment the OS won't show reads unknown, never no token`, async (ctx) => {
    expect(['helper.c', 'helper-linux.c'].filter((name) => existsSync(join(REPO, 'packages', 'supervisor', 'native', name)))).toEqual([]);
    if (process.getuid?.() === 0) ctx.skip('INCONCLUSIVE: run as root, the OS shows every process\'s environment, so none is unreadable');
    const serve = serveHelper([builtHelper(), 'serve']);
    const tokenOfInit = await serve.ask('token 1');
    serve.close();
    expect(tokenOfInit).toEqual(['OK 1', 'U']);
  }, TIMEOUT);
});
