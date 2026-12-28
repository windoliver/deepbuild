import { spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLI, MINUTE, NODE, REPO, blocked, built, cleanup, deep, makeWorld, own, requireOwnHome, requireWindows, shown, startHub, tilde } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

describe('#1355 the app on Windows', () => {
  it('#1355 the app\'s own check of the hub reaches a running hub over its pipe, and with none running names the hub that didn\'t answer', async () => {
    requireWindows();
    const app = join(REPO, 'target', 'debug', 'deep-app.exe');
    if (!existsSync(app)) blocked('target/debug/deep-app.exe is missing; run cargo build --locked -p deep-app first');
    const w = makeWorld();
    const checked = () => spawnSync(app, ['--hub-check'], { env: w.env, cwd: w.dir, encoding: 'utf8', windowsHide: true, timeout: 2 * MINUTE });
    const alone = checked();
    expect([alone.status, alone.stdout.trim()], `with no hub running the check exits 1 and prints nothing: ${tilde(alone.stderr).slice(0, 400)}`).toEqual([1, '']);
    expect(tilde(alone.stderr), 'it names the hub it asked, under the account\'s own DeepBuild folder').toMatch(/the hub at .*DeepBuild.hub\.sock didn't answer/);
    await startHub(w);
    const reached = checked();
    expect(reached.status, `with the hub running the check exits 0: ${tilde(reached.stderr).slice(0, 400)}`).toBe(0);
    expect(reached.stdout.trim(), 'it says the hub is one the app can speak to, by its contract').toMatch(/^hub ok: contract \d+\.\d+$/);
  }, 10 * MINUTE);

  it('#1355 the app opens its window, draws a first frame, and answers deep open over a pipe of its own', async () => {
    requireWindows();
    const program = join(REPO, 'target', 'debug', 'deep-app.exe');
    if (!existsSync(program)) blocked('target/debug/deep-app.exe is missing; run cargo build --locked -p deep-app first');
    const w = makeWorld();
    await startHub(w);
    const unknownAsk = 'ask/01ARZ3NDEKTSV4RRFFQ69G5FAV';
    const before = await deep(w, ['open', unknownAsk], {}, MINUTE);
    expect(before.stdout, `with no app running, deep open has no answer to print: ${shown(before)}`).toBe('');
    const app = spawn(program, [], { env: w.env, cwd: w.dir, stdio: ['ignore', 'ignore', 'pipe'] });
    if (app.pid) own(app.pid);
    let said = '';
    let ended: number | null | undefined;
    app.stderr.setEncoding('utf8').on('data', (text: string) => { said += text; });
    app.on('exit', (code) => { ended = code; });
    await new Promise<void>((done) => {
      const look = (): void => { if (/first-frame-ms/.test(said) || ended !== undefined) done(); };
      app.stderr.on('data', look);
      app.on('exit', look);
      look();
      setTimeout(done, 2 * MINUTE); // deadline: only bounds the wait for the app's first-frame line or its exit
    });
    expect(ended, `the app is still running once its window is up: ${tilde(said).slice(-600)}`).toBeUndefined();
    expect(said, 'the app says how long its first frame took').toMatch(/first-frame-ms \d/);
    const answered = await deep(w, ['open', unknownAsk], {}, MINUTE);
    expect(answered.stdout.trim(), `the running app answers for an ask it doesn't hold: ${shown(answered)}`).toBe(`No match for "${unknownAsk}"`);
  }, 10 * MINUTE);

  it('#1355 the Set up the app runs, headless, installs the agent, adds DeepBuild to it, starts the hub, prints the one line setup ends with, and returns to its caller while that hub runs on', async () => {
    requireWindows();
    const program = join(REPO, 'target', 'debug', 'deep-app.exe');
    if (!existsSync(program)) blocked('target/debug/deep-app.exe is missing; run cargo build --locked -p deep-app first');
    const w = makeWorld();
    await requireOwnHome(w);
    const launched = join(w.dir, 'launched');
    const installer = join(w.dir, 'installer.ps1');
    writeFileSync(installer, ["$bin = Join-Path $env:USERPROFILE '.local/bin'", 'New-Item -ItemType Directory -Force -Path $bin | Out-Null', "Copy-Item -Path $env:DH1355_STAND_IN -Destination (Join-Path $bin 'claude.exe')"].join(String.fromCharCode(10)));
    const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');
    writeFileSync(join(w.dir, 'enroll'), 'console.log(JSON.stringify({ public_key: process.env.DH1355_PUBLIC_KEY }));');
    const env = { ...w.env, DEEP_HUB_LAUNCHER: built(w, 'launcher'), DH1355_NODE: NODE, DH1355_CLI: CLI, DH1355_LAUNCHED: launched, DEEP_HUB_TEST_INSTALLER: installer, DH1355_STAND_IN: built(w, 'no-proof'), DEEP_HUB_TEST_HELLO: NODE, DH1355_PUBLIC_KEY: key };
    const from = Date.now();
    const setUp = spawnSync(program, ['--set-up'], { env, cwd: w.dir, encoding: 'utf8', windowsHide: true, timeout: 5 * MINUTE });
    const took = Date.now() - from;
    for (const pid of existsSync(launched) ? readFileSync(launched, 'utf8').split(String.fromCharCode(10)).map(Number).filter((n) => n > 0) : []) own(pid);
    expect(setUp.status, `deep-app --set-up exits 0: ${tilde(setUp.stderr).slice(0, 800)}`).toBe(0);
    expect(setUp.stdout.trim(), 'it prints the line setup ends with').toMatch(/^Claude Code is installed with its maker's own installer\..*the hub starts at login\.$/);
    expect(existsSync(join(w.root, 'setup-finished.json')), 'setup finished in this home').toBe(true);
    const status = await deep(w, ['hub', 'status'], {}, MINUTE);
    expect(status.code, `the hub Set up started answers: ${shown(status)}`).toBe(0);
    // deadline: setup waits five minutes for a hub that holds its pipes, so this only turns that wait into a failure
    expect(took, 'the caller had its answer well inside the five minutes it would wait for a hub that held its pipes').toBeLessThan(2 * MINUTE);
  }, 10 * MINUTE);
});
