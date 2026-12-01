import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, REPO, blocked, cleanup, makeWorld, parsed, requireWindows, tilde } from '../../acceptance/1355/helpers.ts';

afterEach(cleanup, 3 * MINUTE);

describe('#1355 a path guard on Windows', () => {
  it('#1355 deep-hook matches a write under a guarded folder however Windows lets the path be spelled, and no write beside it', () => {
    requireWindows();
    const hook = join(REPO, 'target', 'debug', 'deep-hook.exe');
    if (!existsSync(hook)) blocked('target/debug/deep-hook.exe is missing; run cargo build --locked -p deep-hook first');
    const w = makeWorld();
    const [guarded, beside] = ['Guarded', 'beside'].map((name) => { mkdirSync(join(w.dir, name, 'sub'), { recursive: true }); return join(w.dir, name); }) as [string, string];
    writeFileSync(join(guarded, 'sub', 'kept.txt'), 'kept');
    const entry = { match: `write:${guarded} ${guarded}/*`, scope: 'all_repos', mode: 'block', fail_closed: true, reason: 'This folder is read-only to every session.', next_step: 'Write in your own worktree.' };
    const matches = (file: string): unknown => {
      const call = { tool_name: 'Write', tool_input: { file_path: file, content: 'x' }, cwd: w.dir };
      const ran = spawnSync(hook, ['check'], { input: JSON.stringify({ entry, call }), env: w.env, cwd: w.dir, encoding: 'utf8', windowsHide: true });
      return parsed(ran.stdout.trim())?.matched ?? `deep-hook check said ${tilde(ran.stdout + ran.stderr).slice(0, 300)}`;
    };
    const under = join(guarded, 'sub', 'kept.txt');
    expect(matches(under), `a write to ${tilde(under)}, under the guarded folder, as Windows spells it`).toBe(true);
    expect(matches(under.toUpperCase().replaceAll(join('a', 'b').slice(1, 2), '/')), 'the same file in capitals and with forward slashes, which Windows opens as the same file').toBe(true);
    expect(matches(join(guarded, 'new.txt')), 'a file the write would make in the guarded folder').toBe(true);
    expect(matches(join(beside, 'sub', 'free.txt')), 'a write beside the guarded folder').toBe(false);
  }, 5 * MINUTE);

  it('#1355 a write to a hard link of a guarded file meets its guard on Windows, as on a Mac, and a write to a copy of it does not', () => {
    requireWindows();
    const hook = join(REPO, 'target', 'debug', 'deep-hook.exe');
    if (!existsSync(hook)) blocked('target/debug/deep-hook.exe is missing; run cargo build --locked -p deep-hook first');
    const w = makeWorld();
    const [kept, elsewhere] = ['kept', 'elsewhere'].map((name) => { mkdirSync(join(w.dir, name)); return join(w.dir, name); }) as [string, string];
    const token = join(kept, 'control.token');
    writeFileSync(token, 'secret');
    const linked = join(elsewhere, 'linked.txt');
    linkSync(token, linked);
    const copied = join(elsewhere, 'copied.txt');
    copyFileSync(token, copied);
    const entry = { match: `write:${token}`, scope: 'all_repos', mode: 'block', fail_closed: true, reason: 'The control token is the hub\'s alone.', next_step: 'Leave it.' };
    const matches = (file: string): unknown => {
      const call = { tool_name: 'Write', tool_input: { file_path: file, content: 'x' }, cwd: w.dir };
      const ran = spawnSync(hook, ['check'], { input: JSON.stringify({ entry, call }), env: w.env, cwd: w.dir, encoding: 'utf8', windowsHide: true });
      return parsed(ran.stdout.trim())?.matched ?? `deep-hook check said ${tilde(ran.stdout + ran.stderr).slice(0, 300)}`;
    };
    expect([matches(token), matches(linked), matches(copied)], 'the guarded file itself, a hard link of it in another folder, and a copy of it').toEqual([true, true, false]);
  }, 5 * MINUTE);
});
