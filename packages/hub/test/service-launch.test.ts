import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it, vi } from 'vitest';
import { removeService, serviceFile } from '../src/service.js';
import { removeHome } from './hub.js';
import { launched, writeLauncher } from './launcher.js';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const tmp = realpathSync(mkdtempSync('/tmp/deep-svc-launch-'));
const started: number[] = [];
const stop = (pid: number): boolean => { try { return process.kill(pid); } catch { return false; } };
afterAll(() => {
  for (const pid of started) stop(pid);
  removeHome(tmp);
});

it('the login service starts the hub once, with its collector, with idle collections off and with no incremental marking', async () => {
  const home = join(tmp, 'h');
  mkdirSync(home);
  const loads = join(tmp, 'loads');
  const preload = join(tmp, 'preload.mjs');
  writeFileSync(preload, `import { appendFileSync } from 'node:fs';\nimport { isMainThread } from 'node:worker_threads';\nif (isMainThread) appendFileSync(${JSON.stringify(loads)}, JSON.stringify({ pid: process.pid, gc: typeof globalThis.gc, flags: process.execArgv }) + '\\n');\n`);
  const launcher = join(tmp, 'launcher');
  writeLauncher(launcher, join(tmp, 'pids'), preload);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const env = { HOME: home, PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, SHELL: '/bin/sh', DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), XDG_CONFIG_HOME: join(home, '.config'), DEEP_HUB_LAUNCHER: launcher };
  const ran = spawnSync(process.execPath, ['--no-warnings', CLI, 'hub', 'start'], { env, cwd: tmp, encoding: 'utf8', timeout: 120_000 });
  started.push(...launched(join(tmp, 'pids')));
  expect(ran.status, ran.stdout + ran.stderr).toBe(0);
  const read = readFileSync(loads, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { pid: number; gc: string; flags: string[] });
  expect(read.filter((l) => l.pid === started[0]), 'the hub started once, never relaunching itself').toHaveLength(1);
  expect(read[0], 'with the collector, idle collections off and no incremental marking from its launch').toMatchObject({ gc: 'function', flags: expect.arrayContaining(['--expose-gc', '--memory-reducer-gc-count=0', '--no-incremental-marking']) });
}, 150_000);

it.skipIf(process.platform === 'win32')('an undone setup unloads the login service only when it is known to be the one this home loaded', () => {
  const [bin, calls] = [join(tmp, 'bin'), join(tmp, 'calls')];
  mkdirSync(bin);
  for (const manager of ['launchctl', 'systemctl']) {
    writeFileSync(join(bin, manager), `#!/bin/sh\necho "$@" >> ${calls}\ncase "$*" in *print*) printf '\\tpath = %s\\n' "$LOADED_FROM" ;; *FragmentPath*) echo "$LOADED_FROM" ;; esac\n`);
    chmodSync(join(bin, manager), 0o755);
  }
  vi.stubEnv('HOME', join(tmp, 'undone'));
  vi.stubEnv('PATH', `${bin}:/usr/bin:/bin`);
  const file = serviceFile();
  const undone = (loadedFrom: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '');
    writeFileSync(calls, '');
    vi.stubEnv('LOADED_FROM', loadedFrom);
    removeService();
    return { unloaded: /^bootout|disable --now/m.test(readFileSync(calls, 'utf8')), written: existsSync(file) };
  };
  try {
    expect(file.startsWith(tmp), file).toBe(true);
    expect(undone(file)).toEqual({ unloaded: true, written: false });
    expect(undone(join(tmp, 'other', basename(file)))).toEqual({ unloaded: false, written: false });
    expect(undone('')).toEqual({ unloaded: false, written: false });
  } finally {
    vi.unstubAllEnvs();
  }
});
