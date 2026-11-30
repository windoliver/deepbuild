import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, REPO, blocked, cleanup, deep, makeWorld, own, requireWindows, shown, startHub, tilde } from '../../acceptance/1355/helpers.ts';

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
    for (const deadline = Date.now() + 2 * MINUTE; !/first-frame-ms/.test(said) && ended === undefined && Date.now() < deadline;) await new Promise((done) => setTimeout(done, 100));
    expect(ended, `the app is still running once its window is up: ${tilde(said).slice(-600)}`).toBeUndefined();
    expect(said, 'the app says how long its first frame took').toMatch(/first-frame-ms \d/);
    const answered = await deep(w, ['open', unknownAsk], {}, MINUTE);
    expect(answered.stdout.trim(), `the running app answers for an ask it doesn't hold: ${shown(answered)}`).toBe(`No match for "${unknownAsk}"`);
  }, 10 * MINUTE);
});
