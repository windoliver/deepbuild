import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { cleanup, deep, hubWithSetup, makeHome, shown, stopHub } from '../../../tests/acceptance/39/helpers.ts';

afterEach(cleanup, 60_000);

it('deep setup --undo with no hub up asks the OS itself, takes DeepBuild out, and ends with each file it had to leave and the command that finishes it', async () => {
  const h = makeHome();
  const settings = join(h.home, '.claude', 'settings.json');
  const confirm = join(h.tmp, 'confirm');
  const mine = '{"model":"opus"}';
  writeFileSync(settings, mine);
  await stopHub(await hubWithSetup(h));
  const [claude, codex, config] = [settings, h.hooksFile, h.configToml].map((file) => readFileSync(file, 'utf8')) as [string, string, string];

  writeFileSync(confirm, 'cancelled');
  const cancelled = await deep(h, ['setup', '--undo']);
  expect(cancelled.stderr).toMatch(/^deep setup --undo changed nothing: the OS didn't confirm you/);
  expect(cancelled.code, shown(cancelled)).toBe(3);
  expect(readFileSync(settings, 'utf8')).toBe(claude);

  writeFileSync(confirm, 'confirmed');
  writeFileSync(settings, claude.slice(0, -3));
  writeFileSync(h.hooksFile, codex.slice(0, -3));
  writeFileSync(h.configToml, config.replace(/^command = .*$/m, 'command = "/opt/mine/deep"'));
  const partly = await deep(h, ['setup', '--undo']);
  expect(partly.code, shown(partly)).toBe(1);
  expect(partly.stdout).not.toMatch(/removed from .*(Claude Code|Codex)|as they were/);
  expect(partly.stdout.trimEnd().split('\n').slice(-3)).toEqual([...[settings, h.hooksFile].map((file) =>
    expect.stringMatching(new RegExp(`^Not removed yet: ${file} isn't JSON: .*; fix it, then run deep setup --undo again\\.$`))),
  expect.stringMatching(new RegExp(`^Not removed yet: ${h.configToml} still holds \\[mcp_servers\\.deep\\], .*; fix it, then run deep setup --undo again\\.$`))]);
  expect(readFileSync(settings, 'utf8')).toBe(claude.slice(0, -3));

  writeFileSync(settings, claude);
  writeFileSync(h.hooksFile, codex);
  const server = await deep(h, ['setup', '--undo']);
  expect(server.code, shown(server)).toBe(1);
  expect(server.stdout).toMatch(/^DeepBuild is removed from Claude Code, and the hub's login service is gone\./m);
  expect(server.stdout.trimEnd().split('\n').filter((line) => line.startsWith('Not removed yet:'))).toEqual([expect.stringContaining(`${h.configToml} still holds [mcp_servers.deep]`)]);
  expect(existsSync(join(h.root, 'claude-hooks.json')), "what a hub would put Claude Code's entries back from").toBe(false);

  writeFileSync(h.configToml, config);
  const done = await deep(h, ['setup', '--undo']);
  expect(done.code, shown(done)).toBe(0);
  expect(done.stdout).toMatch(/^DeepBuild is removed from Codex, and the hub's login service is gone; your settings are as they were\./m);
  expect(readFileSync(settings, 'utf8')).toBe(mine);
  expect(existsSync(h.configToml) ? readFileSync(h.configToml, 'utf8') : '').not.toContain('mcp_servers.deep');
  expect([h.hooksFile, join(h.root, 'setup.json'), join(h.root, 'claude-hooks.json'), join(h.root, 'codex-hooks.json')].filter((file) => existsSync(file))).toEqual([]);
}, 180_000);
