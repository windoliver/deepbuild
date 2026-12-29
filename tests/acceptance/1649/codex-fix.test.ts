import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openAsks, type Asks } from '@deepbuild/asks';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { DoctorTasks } from '../../../packages/hub/src/doctor-tasks.js';

type Obj = Record<string, unknown>;
const PLANT = 'codex-fix-rewrites-claude';
const CODEX_VERSION = '0.160.0';
const PRESS_MS = 240_000;
const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const kept = ['HOME', 'PATH', 'SHELL', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'DEEP_HUB_PLANT', 'DEEP_HUB_LAUNCHER', 'DEEP_HUB_TEST_CONFIRM', 'DEEP_HUB_TEST_KEYCHAIN', 'DEEP_HUB_TEST_LOGINCTL'] as const;
const before = Object.fromEntries(kept.map((key) => [key, process.env[key]]));

interface World {
  tmp: string;
  home: string;
  root: string;
  record: RecordStore;
  asks: Asks;
  doctor: DoctorTasks;
  fixed: Obj[];
}

let world: World | undefined;

const tilde = (home: string, path: string): string => `~/${relative(home, path)}`;
const sha = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex');

function writeProgram(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, { mode: 0o755 });
}

function filesUnder(home: string, paths: string[]): Map<string, string> {
  const found = new Map<string, string>();
  const walk = (path: string): void => {
    if (!existsSync(path)) return;
    const stat = lstatSync(path);
    if (stat.isDirectory()) for (const name of readdirSync(path)) walk(join(path, name));
    else if (stat.isFile()) found.set(tilde(home, path), sha(path));
  };
  for (const path of paths) walk(path);
  return found;
}

const claudeFiles = (w: World): Map<string, string> => filesUnder(w.home, [join(w.home, '.claude', 'settings.json'), join(w.home, '.claude.json')]);
const agentFiles = (w: World): Map<string, string> => filesUnder(w.home, [join(w.home, '.claude'), join(w.home, '.claude.json'), join(w.home, '.codex')]);

function changedFiles(was: Map<string, string>, now: Map<string, string>): string[] {
  return [...new Set([...was.keys(), ...now.keys()])].filter((name) => was.get(name) !== now.get(name)).sort();
}

async function openWorld(plant: string | undefined): Promise<World> {
  const tmp = realpathSync(mkdtempSync('/tmp/deep1649-'));
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  const root = join(home, '.deepbuild');
  const installed = join(root, 'versions', 'current', 'bin');
  mkdirSync(root, { recursive: true });
  writeProgram(join(installed, 'deep-hook'), '#!/bin/sh\ncase "$1" in --help) echo "deep-hook: the deep MCP server and the hooks DeepBuild runs" ;; esac\nexit 0\n');
  writeProgram(join(installed, 'deep'), '#!/bin/sh\nexit 0\n');
  writeProgram(join(bin, 'codex'), `#!/bin/sh\ncase "$1" in --version) echo "codex-cli ${CODEX_VERSION}" ;; esac\nexit 0\n`);
  writeProgram(join(tmp, 'launcher'), '#!/bin/sh\nexit 0\n');
  writeProgram(join(tmp, 'loginctl'), '#!/bin/sh\nexit 1\n');
  const hook = join(installed, 'deep-hook');
  const entry = (event: string) => ({ matcher: '*', hooks: [{ type: 'command', command: `exec '${hook}' claude-code ${event}` }] });
  const ours = { PreToolUse: [entry('PreToolUse')], Stop: [entry('Stop')] };
  const servers = { deepbuild: { type: 'stdio', command: hook, args: ['mcp'] }, 'deep-actions': { type: 'stdio', command: hook, args: ['mcp', 'actions'] } };
  writeFileSync(join(root, 'claude-hooks.json'), JSON.stringify({ hooks: ours, servers }));
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify({ model: 'opus', permissions: { allow: ['Bash(npm test)'] }, hooks: { ...ours, Notification: [{ hooks: [{ type: 'command', command: 'say done' }] }] } }, null, '\t'));
  writeFileSync(join(home, '.claude.json'), JSON.stringify({ numStartups: 41, projects: { '~/work': { allowedTools: [] } }, mcpServers: { ...servers, mine: { type: 'stdio', command: 'my-server' } } }));
  mkdirSync(join(home, '.codex'), { recursive: true });
  writeFileSync(join(home, '.codex', 'config.toml'), 'model = "gpt-5"\n');
  process.env.HOME = home;
  process.env.PATH = [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(':');
  process.env.SHELL = '/bin/sh';
  process.env.DEEP_HUB_LAUNCHER = join(tmp, 'launcher');
  process.env.DEEP_HUB_TEST_CONFIRM = join(tmp, 'confirm');
  process.env.DEEP_HUB_TEST_KEYCHAIN = join(tmp, 'keychain.json');
  process.env.DEEP_HUB_TEST_LOGINCTL = join(tmp, 'loginctl');
  delete process.env.CLAUDE_CONFIG_DIR;
  delete process.env.CODEX_HOME;
  if (plant) process.env.DEEP_HUB_PLANT = plant;
  else delete process.env.DEEP_HUB_PLANT;
  let now = Date.UTC(2026, 11, 28, 12);
  const record = await openRecord({ path: join(root, 'record.db'), now: () => now });
  const asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  const fixed: Obj[] = [];
  const doctor = new DoctorTasks({
    root, plant, now: () => (now += 1000), raw: (sql, params) => record.raw(sql, params), loginPath: () => '', notifications: () => 'allowed', telemetry: async () => [],
    raise: (ask) => asks.raise(core, 'doctor.item', ask), cleared: (proves, item) => asks.stillFails(proves, [], item), stillFails: (proves, reasons) => asks.stillFails(proves, reasons),
    fixed: async (data) => { fixed.push(data); },
  });
  world = { tmp, home, root, record, asks, doctor, fixed };
  return world;
}

async function codexRow(w: World): Promise<string> {
  w.doctor.stopInputsMayHaveChanged();
  await w.doctor.tick();
  const open = new Set((await w.asks.needsYou()).map((c) => c.ask));
  const raised = (await w.record.raw(`SELECT id FROM events WHERE kind = 'ask.created' AND json_extract(data, '$.proves') = 'doctor codex.hooks' ORDER BY log_pos`)) as { id: string }[];
  const handles = raised.map((r) => `ask:${r.id}`).filter((handle) => open.has(handle));
  expect(handles, "the Codex row in Needs you (doctor codex.hooks, not_set_up)").toHaveLength(1);
  return handles[0]!;
}

async function press(w: World, handle: string): Promise<unknown> {
  return w.doctor.fix(handle).catch((refused: unknown) => refused);
}

function codexHookCommands(home: string): Record<string, string[]> {
  const file = join(home, '.codex', 'hooks.json');
  expect(existsSync(file), `${tilde(home, file)} after the press`).toBe(true);
  const hooks = (JSON.parse(readFileSync(file, 'utf8')) as { hooks?: Record<string, { hooks?: { command?: string }[] }[]> }).hooks ?? {};
  return Object.fromEntries(Object.entries(hooks).map(([event, groups]) => [event, groups.flatMap((g) => (g.hooks ?? []).map((h) => String(h.command)))]));
}

function codexServerTables(home: string): string[] {
  const text = readFileSync(join(home, '.codex', 'config.toml'), 'utf8');
  return [...text.matchAll(/^\[mcp_servers\.([^\]\s]+)\][^\[]*?^command = "([^"]*)"/gms)].filter((m) => m[2]!.includes('deep-hook')).map((m) => m[1]!);
}

afterEach(async () => {
  if (world) {
    world.doctor.close();
    await world.record.close();
    rmSync(world.tmp, { recursive: true, force: true });
    world = undefined;
  }
  for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
});

it("#1649.d55f4ea7 the Codex row's button adds Codex's hook entries and MCP server, leaves Claude Code's settings and ~/.claude.json byte-identical, and a second press changes nothing", async () => {
  const w = await openWorld(undefined);
  const handle = await codexRow(w);
  const claudeBefore = claudeFiles(w);
  await press(w, handle);
  const commands = codexHookCommands(w.home);
  for (const event of ['PreToolUse', 'Stop']) expect(commands[event] ?? [], `DeepBuild's ${event} entry in ~/.codex/hooks.json`).toContainEqual(expect.stringMatching(/deep-hook'? codex /));
  expect(codexServerTables(w.home), "DeepBuild's MCP server in ~/.codex/config.toml").toHaveLength(1);
  expect(changedFiles(claudeBefore, claudeFiles(w)), "Claude Code's files the press changed").toEqual([]);
  const afterFirst = agentFiles(w);
  const fixesBefore = w.fixed.length;
  await press(w, handle);
  expect(changedFiles(afterFirst, agentFiles(w)), 'agent files the second press changed').toEqual([]);
  expect(w.fixed.slice(fixesBefore).flatMap((f) => (Array.isArray(f.changed) ? f.changed : [])), "files the second press's fix says it changed").toEqual([]);
}, PRESS_MS);

it(`#1649.d55f4ea7 planted twin ${PLANT}: a press that rewrites Claude Code's settings fails the byte-identical check, naming ~/.claude/settings.json`, async () => {
  const w = await openWorld(PLANT);
  const handle = await codexRow(w);
  const claudeBefore = claudeFiles(w);
  await press(w, handle);
  expect(changedFiles(claudeBefore, claudeFiles(w)), "Claude Code's files the planted press changed").toContain('~/.claude/settings.json');
}, PRESS_MS);
