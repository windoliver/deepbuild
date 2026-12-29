import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openAsks, type Asks } from '@deepbuild/asks';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { DoctorTasks } from '../src/doctor-tasks.js';

const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const CODEX = "DeepBuild can't check Codex's work: its entries there changed or can't run.";
const before = { HOME: process.env.HOME, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR, CODEX_HOME: process.env.CODEX_HOME };

let home: string;
let record: RecordStore;
let asks: Asks;
let now: number;
let opened: DoctorTasks[];

const files = () => ({ settings: join(home, '.claude', 'settings.json'), user: join(home, '.claude.json'), hooks: join(home, '.codex', 'hooks.json'), config: join(home, '.codex', 'config.toml') });
const bytes = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : undefined);
const claudeBytes = () => [bytes(files().settings), bytes(files().user)];
const allBytes = () => Object.values(files()).map(bytes);

const doctorWith = (plant: string | undefined): DoctorTasks => {
  const doctor = new DoctorTasks({
    root: join(home, '.deepbuild'), plant, now: () => now, raw: (sql, params) => record.raw(sql, params), loginPath: () => '', notifications: () => 'allowed', telemetry: async () => [],
    raise: (ask) => asks.raise(core, 'doctor.item', ask), cleared: (proves, item) => asks.stillFails(proves, [], item), stillFails: (proves, reasons) => asks.stillFails(proves, reasons), fixed: async () => undefined,
  });
  opened.push(doctor);
  return doctor;
};

const codexRow = async (doctor: DoctorTasks): Promise<string | undefined> => {
  now += 1000;
  doctor.stopInputsMayHaveChanged();
  await doctor.tick();
  const open = (await asks.needsYou()).map((c) => c.ask);
  const raised = (await record.raw(`SELECT id FROM events WHERE kind = 'ask.created' AND json_extract(data, '$.question') = ?`, [CODEX])) as { id: string }[];
  return raised.map((r) => `ask:${r.id}`).find((handle) => open.includes(handle));
};

const pressLeavesOthersAlone = async (plant: string | undefined): Promise<string[]> => {
  const doctor = doctorWith(plant);
  const handle = await codexRow(doctor);
  if (!handle) return ['no Codex row in Needs you to press'];
  const claude = claudeBytes();
  const fixed = await doctor.fix(handle);
  const failures: string[] = [];
  if (fixed.result !== 'cleared') failures.push(`the press read ${String(fixed.result)}`);
  const changed = claudeBytes();
  if (changed[0] !== claude[0]) failures.push(`the press rewrote ${files().settings}`);
  if (changed[1] !== claude[1]) failures.push(`the press rewrote ${files().user}`);
  return failures;
};

beforeEach(async () => {
  home = realpathSync(mkdtempSync('/tmp/deep-1649-fix-'));
  process.env.HOME = home;
  delete process.env.CLAUDE_CONFIG_DIR;
  delete process.env.CODEX_HOME;
  const root = join(home, '.deepbuild');
  const bin = join(home, 'bin');
  mkdirSync(root);
  mkdirSync(bin);
  mkdirSync(join(home, '.claude'));
  const hook = join(root, 'deep-hook');
  writeFileSync(hook, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(join(bin, 'codex'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  process.env.PATH = `${bin}:/usr/bin:/bin`;
  const command = `exec '${hook}' claude-code PreToolUse`;
  writeFileSync(join(root, 'config.json'), JSON.stringify({ hook: { binary: hook } }));
  writeFileSync(join(root, 'claude-hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command }] }] } }));
  writeFileSync(files().settings, `{"permissions":{"allow":["Bash(ls)"]},\n\t"hooks":{"PreToolUse":[{"matcher":"*","hooks":[{"type":"command","command":${JSON.stringify(command)}}]}]}}`);
  writeFileSync(files().user, `{"numStartups":3,"mcpServers":{"yours":{"command":"yours"}}}`);
  now = Date.UTC(2026, 11, 28, 12);
  record = await openRecord({ path: join(root, 'record.db'), now: () => now });
  asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  opened = [];
});
afterEach(async () => {
  for (const doctor of opened) doctor.close();
  await record.close();
  for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  rmSync(home, { recursive: true, force: true });
});

it("pressing Fix on a Codex that Set up never reached adds Codex's hook entries and MCP server and leaves Claude Code's settings and ~/.claude.json byte-identical", async () => {
  const doctor = doctorWith(undefined);
  const handle = await codexRow(doctor);
  expect(handle, 'no Codex row in Needs you').toBeDefined();
  const claude = claudeBytes();
  const fixed = await doctor.fix(handle!);
  expect(fixed).toMatchObject({ item: 'codex.hooks', result: 'cleared', changed: expect.arrayContaining(['~/.codex/hooks.json', '~/.codex/config.toml']) });
  const hooks = JSON.parse(bytes(files().hooks) ?? '{}') as { hooks?: Record<string, unknown[]> };
  expect(Object.keys(hooks.hooks ?? {})).toEqual(expect.arrayContaining(['SessionStart', 'PreToolUse', 'Stop']));
  expect(bytes(files().config)).toMatch(/\[mcp_servers\.deep\]/);
  expect(claudeBytes()).toEqual(claude);
  expect(await codexRow(doctor), 'the Codex row stays in Needs you after its fix').toBeUndefined();
});

it('a second press of the same Fix changes no file', async () => {
  const doctor = doctorWith(undefined);
  const handle = await codexRow(doctor);
  await doctor.fix(handle!);
  const once = allBytes();
  await expect(doctor.fix(handle!)).rejects.toMatchObject({ refusal: { code: 'not_found' } });
  expect(allBytes()).toEqual(once);
});

it("the press's check of the other agents' files passes the real fix", async () => {
  expect(await pressLeavesOthersAlone(undefined)).toEqual([]);
});

it("the press's check of the other agents' files fails a planted fix that rewrites Claude Code's settings, naming the file", async () => {
  expect(await pressLeavesOthersAlone('codex-fix-rewrites-claude')).toEqual([`the press rewrote ${files().settings}`]);
});
