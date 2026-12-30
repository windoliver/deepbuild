import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openAsks, type Asks } from '@deepbuild/asks';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { DoctorTasks } from '../../../packages/hub/src/doctor-tasks.ts';

const CLI = fileURLToPath(new URL('../../../packages/cli/dist/main.js', import.meta.url));
const who = { actor: 'you', scope: 'you' };
const core: Connection = { writer: 'core', ...who };
const kept = { ...process.env };
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1649c-')));
const home = join(tmp, 'home');
const root = join(home, '.deepbuild');
const bin = join(tmp, 'bin');
const nodeDir = join(tmp, 'node');
const stands = join(tmp, 'stands');
const files = {
  settings: join(home, '.claude', 'settings.json'),
  user: join(home, '.claude.json'),
  hooks: join(home, '.codex', 'hooks.json'),
  config: join(home, '.codex', 'config.toml'),
};

let now = Date.now();
let record: RecordStore;
let asks: Asks;
let doctor: DoctorTasks;

const writeProgram = (file: string, text: string): void => {
  writeFileSync(file, text);
  chmodSync(file, 0o755);
};
const bytesOf = (file: string): string | undefined => (existsSync(file) ? readFileSync(file, 'utf8') : undefined);
const tildeOf = (text: string): string => text.split(home).join('~');

const useTestHome = (): void => {
  for (const name of Object.keys(process.env)) if (/^(DEEP_|CLAUDE|CODEX|XDG_)/.test(name)) delete process.env[name];
  Object.assign(process.env, {
    HOME: home,
    PATH: `${bin}:${nodeDir}:/usr/bin:/bin`,
    SHELL: join(stands, 'login-shell'),
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_DATA_HOME: join(home, '.local', 'share'),
    XDG_STATE_HOME: join(home, '.local', 'state'),
    XDG_CACHE_HOME: join(home, '.cache'),
    DEEP_HUB_LAUNCHER: join(stands, 'launcher'),
    DEEP_HUB_TEST_LOGINCTL: join(stands, 'loginctl'),
    DEEP_HUB_TEST_CONFIRM: join(stands, 'confirm'),
  });
};

const writeStandIns = (): void => {
  for (const dir of [home, bin, nodeDir, stands, join(root, 'versions', 'current', 'bin')]) mkdirSync(dir, { recursive: true });
  symlinkSync(process.execPath, join(nodeDir, 'node'));
  writeProgram(join(stands, 'login-shell'), '#!/bin/sh\nprintf %s "$PATH"\n');
  writeProgram(join(stands, 'launcher'), '#!/bin/sh\nexit 1\n');
  writeProgram(join(stands, 'loginctl'), '#!/bin/sh\necho yes\n');
  writeFileSync(join(stands, 'confirm'), 'confirmed\n');
  writeProgram(join(root, 'versions', 'current', 'bin', 'deep-hook'), '#!/bin/sh\nexit 0\n');
  writeProgram(join(root, 'versions', 'current', 'bin', 'deep'), '#!/bin/sh\nexit 0\n');
  writeProgram(join(bin, 'claude'), '#!/bin/sh\ncase "$1" in --version) echo "2.1.0 (Claude Code)" ;; esac\nexit 0\n');
};

const installCodexAfterSetup = (): void => {
  writeProgram(join(bin, 'codex'), '#!/bin/sh\ncase "$1" in --version) echo "codex-cli 0.160.0" ;; esac\nexit 0\n');
  mkdirSync(join(home, '.codex'), { recursive: true });
};

const rewriteClaudeFilesInTheirOwnStyle = (): void => {
  const settings = JSON.parse(readFileSync(files.settings, 'utf8')) as Record<string, unknown>;
  writeFileSync(files.settings, `${JSON.stringify({ ...settings, model: 'opus' }, null, 4)}\n`);
  const user = JSON.parse(readFileSync(files.user, 'utf8')) as Record<string, unknown>;
  writeFileSync(files.user, `${JSON.stringify({ ...user, numStartups: 7 })}\n`);
};

const codexRowHandle = async (): Promise<string | undefined> => {
  now += 1000;
  doctor.stopInputsMayHaveChanged();
  await doctor.tick();
  await asks.tick();
  const open = (await asks.needsYou()).map((c) => c.ask);
  const raised = (await record.raw(`SELECT id FROM events WHERE kind = 'ask.created' AND json_extract(data, '$.proves') = 'doctor codex.hooks' ORDER BY log_pos`)) as { id: string }[];
  return raised.map((r) => `ask:${r.id}`).find((handle) => open.includes(handle));
};

beforeAll(async () => {
  writeStandIns();
  useTestHome();
  const setup = spawnSync(process.execPath, ['--no-warnings', CLI, 'setup'], { env: process.env, cwd: home, encoding: 'utf8', timeout: 180_000 });
  expect(existsSync(join(root, 'claude-hooks.json')), `deep setup with Claude Code alone set nothing up: ${tildeOf(setup.stderr ?? '')}`).toBe(true);
  expect(existsSync(files.hooks), 'deep setup with no Codex wrote Codex hooks').toBe(false);
  installCodexAfterSetup();
  rewriteClaudeFilesInTheirOwnStyle();
  record = await openRecord({ path: join(root, 'record.db'), now: () => now });
  asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  doctor = new DoctorTasks({
    root, plant: undefined, now: () => now, raw: (sql, params) => record.raw(sql, params), loginPath: () => '', notifications: () => 'allowed', telemetry: async () => [],
    raise: (ask) => asks.raise(core, 'doctor.item', ask), cleared: (proves, item) => asks.stillFails(proves, [], item), stillFails: (proves, reasons) => asks.stillFails(proves, reasons), fixed: async () => undefined,
  });
}, 240_000);

afterAll(async () => {
  doctor?.close();
  await record?.close();
  for (const name of Object.keys(process.env)) if (!(name in kept)) delete process.env[name];
  Object.assign(process.env, kept);
  rmSync(tmp, { recursive: true, force: true });
});

it("#1649.d55f4ea7 pressing Fix on the Codex not-set-up row adds Codex's hook entries and MCP server, leaves Claude Code's settings and ~/.claude.json byte-identical, and a second press changes nothing", async () => {
  const handle = await codexRowHandle();
  expect(handle, 'no open Needs-you row for codex.hooks once Codex appeared after setup').toBeDefined();
  const claudeBefore = { settings: bytesOf(files.settings), user: bytesOf(files.user) };

  const pressed = await doctor.fix(handle!);
  expect(pressed).toMatchObject({ item: 'codex.hooks', result: 'cleared' });
  const hooks = JSON.parse(bytesOf(files.hooks) ?? '{}') as { hooks?: Record<string, unknown[]> };
  expect(Object.keys(hooks.hooks ?? {}), 'the press wrote no hook entries into ~/.codex/hooks.json').toEqual(expect.arrayContaining(['SessionStart', 'PreToolUse', 'Stop']));
  expect(bytesOf(files.hooks)).toContain('deep-hook');
  expect(bytesOf(files.config) ?? '', 'the press wrote no MCP server into ~/.codex/config.toml').toMatch(/^\[mcp_servers\.deep\]$/m);
  expect(bytesOf(files.settings), 'the press rewrote ~/.claude/settings.json').toBe(claudeBefore.settings);
  expect(bytesOf(files.user), 'the press rewrote ~/.claude.json').toBe(claudeBefore.user);

  const afterFirst = Object.fromEntries(Object.entries(files).map(([name, file]) => [name, bytesOf(file)]));
  await doctor.fix(handle!).catch(() => undefined);
  expect(Object.fromEntries(Object.entries(files).map(([name, file]) => [name, bytesOf(file)])), 'a second press changed a file').toEqual(afterFirst);
}, 480_000);
