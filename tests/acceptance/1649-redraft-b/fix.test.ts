import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openAsks, type Asks } from '@deepbuild/asks';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { DoctorTasks } from '../../../packages/hub/src/doctor-tasks.ts';

const CLI = fileURLToPath(new URL('../../../packages/cli/dist/main.js', import.meta.url));
const AGENTS = new Set(['claude', 'codex', 'pi', 'paseo']);
const VARIABLES = ['HOME', 'PATH', 'SHELL', 'XDG_CONFIG_HOME', 'DEEP_HUB_LAUNCHER', 'DEEP_HUB_TEST_LOGINCTL', 'DEEP_HUB_TEST_CONFIRM', 'DEEP_DOCTOR_CANVAS_TARGET', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME'];
const saved = Object.fromEntries(VARIABLES.map((name) => [name, process.env[name]]));
const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };

const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1649b-')));
const home = join(tmp, 'h');
const bin = join(tmp, 'bin');
const system = join(tmp, 'system');
const root = join(home, '.deepbuild');
const files = { settings: join(home, '.claude', 'settings.json'), user: join(home, '.claude.json'), hooks: join(home, '.codex', 'hooks.json'), config: join(home, '.codex', 'config.toml') };

let record: RecordStore;
let asks: Asks;
let doctor: DoctorTasks;
let setupSaid = '';

const bytesOf = (file: string): string | undefined => (existsSync(file) ? readFileSync(file, 'utf8') : undefined);
const tilde = (text: string): string => text.split(home).join('~');
const script = (file: string, text: string): void => writeFileSync(file, `#!/bin/sh\n${text}\n`, { mode: 0o755 });

function linkSystemProgramsExceptAgents(): void {
  mkdirSync(system);
  for (const dir of ['/usr/bin', '/bin']) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (AGENTS.has(name) || existsSync(join(system, name))) continue;
      try { symlinkSync(join(dir, name), join(system, name)); } catch { continue; }
    }
  }
}

function writeStandIns(): void {
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, 'node'));
  script(join(bin, 'claude'), 'case "$1" in --version) echo "2.1.0 (Claude Code)" ;; esac\nexit 0');
  script(join(tmp, 'login-shell'), 'exec /bin/sh -c "$3"');
  script(join(tmp, 'launcher'), 'exit 1');
  script(join(tmp, 'loginctl'), 'exit 1');
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const programs = join(root, 'versions', 'current', 'bin');
  mkdirSync(programs, { recursive: true });
  script(join(programs, 'deep-hook'), 'exit 0');
  script(join(programs, 'deep'), 'exit 1');
}

function installCodexAfterSetup(): void {
  script(join(bin, 'codex'), 'case "$1" in --version) echo "codex-cli 0.160.0" ;; esac\nexit 0');
  mkdirSync(join(home, '.codex'));
}

async function openCodexRow(): Promise<string | undefined> {
  doctor.stopInputsMayHaveChanged();
  await doctor.tick();
  await asks.tick();
  const open = new Set((await asks.needsYou()).map((card) => card.ask));
  const raised = (await record.raw(`SELECT id FROM events WHERE kind = 'ask.created' AND json_extract(data, '$.proves') = 'doctor codex.hooks' ORDER BY log_pos`)) as { id: string }[];
  return raised.map((row) => `ask:${row.id}`).find((handle) => open.has(handle));
}

beforeAll(async () => {
  mkdirSync(home);
  writeStandIns();
  linkSystemProgramsExceptAgents();
  Object.assign(process.env, {
    HOME: home, PATH: `${bin}:${system}`, SHELL: join(tmp, 'login-shell'), XDG_CONFIG_HOME: join(home, '.config'),
    DEEP_HUB_LAUNCHER: join(tmp, 'launcher'), DEEP_HUB_TEST_LOGINCTL: join(tmp, 'loginctl'), DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), DEEP_DOCTOR_CANVAS_TARGET: join(tmp, 'no-target'),
  });
  delete process.env.CLAUDE_CONFIG_DIR;
  delete process.env.CODEX_HOME;
  const setup = spawnSync(process.execPath, ['--no-warnings', CLI, 'setup'], { env: process.env, cwd: tmp, encoding: 'utf8', timeout: 200_000 });
  setupSaid = tilde(`${setup.stdout ?? ''}${setup.stderr ?? ''}`);
  installCodexAfterSetup();
  record = await openRecord({ path: join(tmp, 'record.db'), now: () => Date.now() });
  asks = await openAsks({ record, now: () => Date.now(), deliver: () => undefined });
  doctor = new DoctorTasks({
    root, plant: undefined, now: () => Date.now(), raw: (sql, params) => record.raw(sql, params), loginPath: () => process.env.PATH ?? '', notifications: () => 'allowed', telemetry: async () => [],
    raise: (ask) => asks.raise(core, 'doctor.item', ask), cleared: (proves, item) => asks.stillFails(proves, [], item), stillFails: (proves, reasons) => asks.stillFails(proves, reasons), fixed: async () => undefined,
  });
}, 300_000);

afterAll(async () => {
  doctor?.close();
  await record?.close();
  for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  rmSync(tmp, { recursive: true, force: true });
});

it("#1649.d55f4ea7 the Codex row's Fix adds Codex's hook entries and MCP server, leaves Claude Code's settings and ~/.claude.json byte-identical, and a second press changes nothing", async () => {
  const claude = { settings: bytesOf(files.settings), user: bytesOf(files.user) };
  expect(claude.settings, `setup with Claude Code alone wrote no ~/.claude/settings.json: ${setupSaid}`).toBeDefined();
  expect(claude.user, `setup with Claude Code alone wrote no ~/.claude.json: ${setupSaid}`).toBeDefined();

  const handle = await openCodexRow();
  expect(handle, 'Codex on the PATH after setup, with ~/.codex present, raised no codex.hooks row in Needs you').toBeDefined();
  await doctor.fix(handle!);

  const hooks = JSON.parse(bytesOf(files.hooks) ?? '{}') as { hooks?: Record<string, unknown> };
  expect(Object.keys(hooks.hooks ?? {}), "the press wrote none of DeepBuild's hook entries into ~/.codex/hooks.json").toEqual(expect.arrayContaining(['SessionStart', 'PreToolUse', 'Stop']));
  expect(bytesOf(files.config) ?? '', "the press put no DeepBuild MCP server in ~/.codex/config.toml").toMatch(/\[mcp_servers\.deep\]/);
  expect(bytesOf(files.settings), 'the press changed ~/.claude/settings.json').toBe(claude.settings);
  expect(bytesOf(files.user), 'the press changed ~/.claude.json').toBe(claude.user);

  const once = Object.fromEntries(Object.entries(files).map(([name, file]) => [name, bytesOf(file)]));
  await doctor.fix((await openCodexRow()) ?? handle!).catch(() => undefined);
  expect(Object.fromEntries(Object.entries(files).map(([name, file]) => [name, bytesOf(file)])), "a second press changed Codex's or Claude Code's files").toEqual(once);
}, 600_000);
