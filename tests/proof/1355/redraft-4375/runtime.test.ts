import { execFileSync, spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, NODE, REPO, blocked, built, cleanup, makeWorld, own, parsed, requireOwnHome, requireWindows, tilde, type World } from '../../../acceptance/1355/helpers.ts';

const tasks: string[] = [];
const schtasks = (...args: string[]) => spawnSync('schtasks', args, { encoding: 'utf8', windowsHide: true });
afterEach(async () => {
  for (const task of tasks.splice(0)) { schtasks('/End', '/TN', task); schtasks('/Delete', '/TN', task, '/F'); }
  await cleanup();
}, 3 * MINUTE);

const SYSTEM = join(process.env.SystemRoot ?? 'C:/Windows', 'System32');
const NEWLINE = String.fromCharCode(10);

function laidOutRuntime(w: World): string {
  const runtime = join(w.dir, 'app', 'runtime');
  const laid = spawnSync(NODE, [join(REPO, 'scripts', 'app-runtime.mjs'), '--out', runtime], { cwd: REPO, encoding: 'utf8', windowsHide: true, env: { ...process.env, DEEP_FETCH_NETWORK: '1' }, timeout: 20 * MINUTE });
  if (laid.status !== 0 && / links /.test(laid.stderr)) throw Error(`scripts/app-runtime.mjs refused the folder it laid out: ${tilde(laid.stderr).slice(-600)}`);
  if (laid.status !== 0) blocked(`scripts/app-runtime.mjs laid out no runtime folder here: ${tilde(laid.stderr || laid.stdout).slice(-600)}`);
  return runtime;
}
function registersTheTaskUnderATestsOwnName(w: World): string {
  const program = join(w.dir, 'registers-the-task.exe');
  execFileSync('rustc', ['--edition', '2021', '-C', 'target-feature=+crt-static', '-o', program, join(REPO, 'tests', 'proof', '1355', 'fixtures', 'registers-the-task.rs')], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  return program;
}
const withNoNodeAndNoGitOfTheMachine = (w: World, more: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({ ...w.env, PATH: [SYSTEM, join(SYSTEM, 'WindowsPowerShell', 'v1.0')].join(';'), ...more });
const deepOf = (folder: string, args: string[], env: NodeJS.ProcessEnv, cwd: string) =>
  spawnSync(join(SYSTEM, 'cmd.exe'), ['/d', '/s', '/c', `""${join(folder, 'bin', 'deep.cmd')}" ${args.join(' ')}"`], { cwd, env, encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true, timeout: 5 * MINUTE });

describe('#1355 the runtime folder the app ships on Windows, with the panels run in the app', () => {
  it('#1355 the app as scripts/app-folder.mjs lays it out, with no Node and no git of the machine on the PATH: its programs need no library of developer tools, its headless Set up prints the line setup ends with, and the hub of the installed version answers', async () => {
    requireWindows();
    const w = makeWorld();
    await requireOwnHome(w);
    const folder = join(w.dir, 'DeepBuild');
    const laid = spawnSync(NODE, [join(REPO, 'scripts', 'app-folder.mjs'), laidOutRuntime(w), folder], { cwd: REPO, encoding: 'utf8', windowsHide: true, timeout: 20 * MINUTE });
    expect(laid.status, `scripts/app-folder.mjs lays the app out with its runtime folder: ${tilde(laid.stderr).slice(-600)}`).toBe(0);
    const app = join(folder, 'deep-app.exe');
    const { importsOf, VISUAL_CPP_RUNTIME } = await import(pathToFileURL(join(REPO, 'scripts', 'pe-imports.mjs')).href) as { importsOf(file: string): string[]; VISUAL_CPP_RUNTIME: RegExp };
    const shipped = [...readdirSync(folder).filter((name) => name.endsWith('.exe')).sort(), join('runtime', 'bin', 'deep-hook.exe'), join('runtime', 'runtime', 'node.exe'), join('runtime', 'packages', 'supervisor', 'dist', 'helper.exe')];
    expect(readdirSync(folder).filter((name) => name.endsWith('.exe')), 'the folder ships the app, which runs every panel in its own process, as its one top-level program').toEqual(['deep-app.exe']);
    expect(shipped.map((program) => [program, importsOf(join(folder, program)).length > 0, importsOf(join(folder, program)).filter((library) => VISUAL_CPP_RUNTIME.test(library))]), 'each program the folder ships links only what Windows itself has: no Visual C++ runtime library, which comes with developer tools').toEqual(shipped.map((program) => [program, true, []]));
    const task = `DeepBuild proof ${process.pid}`;
    tasks.push(task);
    const installer = join(w.dir, 'installer.ps1');
    writeFileSync(installer, ["$bin = Join-Path $env:USERPROFILE '.local/bin'", 'New-Item -ItemType Directory -Force -Path $bin | Out-Null', "Copy-Item -Path $env:DH1355_STAND_IN -Destination (Join-Path $bin 'claude.exe')"].join(NEWLINE));
    const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
    writeFileSync(join(w.dir, 'enroll'), 'console.log(JSON.stringify({ public_key: process.env.DH1355_PUBLIC_KEY }));');
    const env = withNoNodeAndNoGitOfTheMachine(w, { DEEP_HUB_LAUNCHER: registersTheTaskUnderATestsOwnName(w), DH1355_TASK: task, DEEP_HUB_TEST_INSTALLER: installer, DH1355_STAND_IN: built(w, 'no-proof'), DEEP_HUB_TEST_HELLO: NODE, DH1355_PUBLIC_KEY: key });
    const setUp = spawnSync(app, ['--set-up'], { env, cwd: w.dir, encoding: 'utf8', windowsHide: true, timeout: 5 * MINUTE });
    const current = join(w.root, 'versions', 'current');
    const status = deepOf(current, ['hub', 'status'], env, w.dir);
    const hub = status.status === 0 ? Number(parsed(status.stdout.trim())?.pid) : undefined;
    if (hub) own(hub);
    expect(setUp.status, `deep-app --set-up exits 0: ${tilde(setUp.stderr).slice(-800)}`).toBe(0);
    expect(setUp.stdout.trim(), 'it prints the line setup ends with').toMatch(/^Claude Code is installed with its maker's own installer\..*the hub starts at login\.$/);
    expect(hub, 'the hub of the installed version answers').toBeGreaterThan(0);
  }, 30 * MINUTE);
});
