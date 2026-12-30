import { afterEach, expect, test } from 'vitest';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const MINUTE = 60_000;

interface World { tmp: string; home: string; bin: string; env: NodeJS.ProcessEnv }
interface Ran { code: number | null; stdout: string; stderr: string }
interface Item { item: string; agent: string; code: string; level: string; evidence: string; fix: string }

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function writeProgram(path: string, body: string): string {
  writeFileSync(path, body);
  chmodSync(path, 0o755);
  return path;
}

function openWorld(): World {
  const tmp = realpathSync(mkdtempSync('/tmp/dh1649-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  mkdirSync(home);
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, 'node'));
  for (const name of ['launchctl', 'systemctl']) writeProgram(join(bin, name), '#!/bin/sh\nexit 1\n');
  writeProgram(join(bin, 'claude'), '#!/bin/sh\nexit 0\n');
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const env = { HOME: home, PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, SHELL: '/bin/sh', LC_ALL: 'C', DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') };
  return { tmp, home, bin, env };
}

function addCodexBinary(w: World): string {
  return writeProgram(join(w.bin, 'codex'), '#!/bin/sh\necho "codex-cli 0.160.0"\n');
}

function runDeep(w: World, args: readonly string[]): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: w.tmp, env: w.env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 5 * MINUTE, killSignal: 'SIGKILL' });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function itemsOf(stdout: string): Item[] {
  return stdout.split('\n').flatMap((line) => {
    try {
      const item: unknown = JSON.parse(line);
      return item && typeof item === 'object' && 'item' in item ? [item as Item] : [];
    } catch {
      return [];
    }
  });
}

const withHomeAsTilde = (w: World, text: string): string => text.replaceAll(w.home, '~');
const shown = (w: World, r: Ran): string => withHomeAsTilde(w, `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`);

test('#1649.fde316a2 deep doctor fails codex.hooks with not_set_up, naming the codex binary added after setup ran with none on the PATH', async () => {
  const w = openWorld();
  const setup = await runDeep(w, ['setup']);
  expect(existsSync(join(w.home, '.deepbuild', 'claude-hooks.json')), `deep setup wrote no hooks: ${shown(w, setup)}`).toBe(true);
  const codex = addCodexBinary(w);
  const doctor = await runDeep(w, ['doctor', '--json']);
  const items = itemsOf(withHomeAsTilde(w, doctor.stdout));
  const codexItems = JSON.stringify(items.filter((i) => i.agent === 'codex'));
  expect(items.find((i) => i.item === 'codex.hooks'), `codex.hooks, with ${codex} added to the PATH after setup; deep doctor exited ${doctor.code}, its Codex items: ${codexItems}, stderr ${JSON.stringify(withHomeAsTilde(w, doctor.stderr.slice(-1500)))}`)
    .toEqual(expect.objectContaining({ code: 'not_set_up', level: 'fail', evidence: expect.stringContaining(codex) }));
}, 12 * MINUTE);
