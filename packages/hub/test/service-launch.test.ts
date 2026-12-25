import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { removeHome } from './hub.js';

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
  writeFileSync(launcher, `#!${process.execPath}
const { spawn } = require('node:child_process'); const fs = require('node:fs');
const text = fs.readFileSync(process.argv[2], 'utf8');
const plist = /<key>ProgramArguments<\\/key>\\s*<array>([\\s\\S]*?)<\\/array>/.exec(text);
const argv = plist
  ? [...plist[1].matchAll(/<string>([\\s\\S]*?)<\\/string>/g)].map((m) => m[1].replace(/&amp;/g, '&'))
  : [.../^ExecStart=(.*)$/m.exec(text)[1].matchAll(/"((?:[^"\\\\]|\\\\.)*)"/g)].map((m) => m[1].replace(/\\\\(.)/g, '$1'));
const child = spawn(argv[0], argv.slice(1), { detached: true, stdio: 'ignore', env: { ...process.env, NODE_OPTIONS: '--import=${preload}' } });
fs.appendFileSync(${JSON.stringify(join(tmp, 'pids'))}, child.pid + '\\n'); child.unref();
`);
  chmodSync(launcher, 0o755);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const env = { HOME: home, PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, SHELL: '/bin/sh', DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), XDG_CONFIG_HOME: join(home, '.config'), DEEP_HUB_LAUNCHER: launcher };
  const ran = spawnSync(process.execPath, ['--no-warnings', CLI, 'hub', 'start'], { env, cwd: tmp, encoding: 'utf8', timeout: 120_000 });
  if (existsSync(join(tmp, 'pids'))) started.push(...readFileSync(join(tmp, 'pids'), 'utf8').split('\n').filter(Boolean).map(Number));
  expect(ran.status, ran.stdout + ran.stderr).toBe(0);
  const read = readFileSync(loads, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { pid: number; gc: string; flags: string[] });
  expect(read.filter((l) => l.pid === started[0]), 'the hub started once, never relaunching itself').toHaveLength(1);
  expect(read[0], 'with the collector, idle collections off and no incremental marking from its launch').toMatchObject({ gc: 'function', flags: expect.arrayContaining(['--expose-gc', '--memory-reducer-gc-count=0', '--no-incremental-marking']) });
}, 150_000);
