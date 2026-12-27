import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openAsks, type Asks } from '@deepbuild/asks';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { DoctorTasks } from '../src/doctor-tasks.js';

const DAY = 86_400_000;
const who = { actor: 'you', scope: 'you' };
const core: Connection = { writer: 'core', ...who };
const card: Connection = { writer: 'app', ...who };
const before = { HOME: process.env.HOME, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };

let home: string;
let now: number;
let record: RecordStore;
let asks: Asks;
let doctor: DoctorTasks;

beforeEach(async () => {
  home = realpathSync(mkdtempSync('/tmp/deep-left-'));
  process.env.HOME = home;
  delete process.env.CLAUDE_CONFIG_DIR;
  const root = join(home, '.deepbuild');
  mkdirSync(root);
  mkdirSync(join(home, '.claude'));
  writeFileSync(join(home, '.claude', 'settings.json'), '{}');
  writeFileSync(join(root, 'claude-hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'exec deep-hook claude-code PreToolUse' }] }] } }));
  now = Date.UTC(2026, 11, 21, 12);
  record = await openRecord({ path: join(root, 'record.db'), now: () => now });
  asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  doctor = new DoctorTasks({
    root, plant: undefined, now: () => now, raw: (sql, params) => record.raw(sql, params), loginPath: () => '', notifications: () => 'allowed', telemetry: async () => [],
    raise: (ask) => asks.raise(core, 'doctor.item', ask), cleared: (proves, item) => asks.stillFails(proves, [], item), stillFails: (proves, reasons) => asks.stillFails(proves, reasons), fixed: async () => undefined,
  });
});
afterEach(async () => {
  doctor.close();
  await record.close();
  for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  rmSync(home, { recursive: true, force: true });
});

const HOOKS = "DeepBuild can't check Claude Code's work: its entries are missing from Claude Code's settings or can't run.";
const CODEX = "DeepBuild can't check Codex's work: its entries there changed or can't run.";
const hooks = async (question: string): Promise<string[]> => {
  const open = (await asks.needsYou()).map((c) => c.ask);
  const raised = await record.raw(`SELECT id FROM events WHERE kind = 'ask.created' AND json_extract(data, '$.question') = ? ORDER BY log_pos`, [question]) as { id: string }[];
  return raised.map((r) => `ask:${r.id}`).filter((handle) => open.includes(handle));
};
const tick = async (question = HOOKS): Promise<string[]> => {
  now += 1000;
  doctor.stopInputsMayHaveChanged();
  await doctor.tick();
  await asks.tick();
  return hooks(question);
};

it('a broken item you leave blocked is not asked about again before the time its card named', async () => {
  const [first, ...more] = await tick();
  expect(more).toEqual([]);
  await asks.answer(card, first!, { option: 'wait' });
  expect(await tick()).toEqual([]);
  now += 6 * DAY;
  expect(await tick()).toEqual([]);
  now += DAY;
  expect(await tick()).toHaveLength(1);
});

it('a broken item you say you fixed is asked about again while it still fails', async () => {
  const [first] = await tick();
  await asks.answer(card, first!, { option: 'done' });
  const [again] = await tick();
  expect(again).toBeDefined();
  expect(again).not.toBe(first);
});

it('Codex on your PATH raises a task once setup has run, and none before', async () => {
  const bin = join(home, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'codex'), '#!/bin/sh\n', { mode: 0o755 });
  process.env.PATH = bin;
  const setUp = join(home, '.deepbuild', 'claude-hooks.json');
  const written = readFileSync(setUp);
  rmSync(setUp);
  expect(await tick(CODEX)).toEqual([]);
  writeFileSync(setUp, written);
  expect(await tick(CODEX)).toHaveLength(1);
});

it("Fix on a Codex that Set up never reached says that it changes Codex's settings", async () => {
  const bin = join(home, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'codex'), '#!/bin/sh\n', { mode: 0o755 });
  process.env.PATH = bin;
  await tick(CODEX);
  const asked = await record.raw(`SELECT json_extract(data, '$.fix.changes') AS changes FROM events WHERE kind = 'ask.created' AND json_extract(data, '$.question') = ?`, [CODEX]) as { changes: string }[];
  expect(asked.map((a) => a.changes)).toEqual([expect.stringContaining("DeepBuild's entries go into Codex's settings beside yours")]);
});
