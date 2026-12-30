import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openAsks, type Asks } from '@deepbuild/asks';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { DoctorTasks } from '../../../packages/hub/src/doctor-tasks.ts';

const TAG = '#1649.bc21a6ee';
const HOUR = 3_600_000;
const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const kept = Object.fromEntries(['HOME', 'PATH', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR'].map((key) => [key, process.env[key]]));

let home: string;
let record: RecordStore;
let asks: Asks;
let doctor: DoctorTasks;

const tilded = (text: string): string => text.replaceAll(home, '~');
const at = (file: string, ms: number): void => utimesSync(file, ms / 1000, ms / 1000);

function setUpWithoutCodex(): void {
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  mkdirSync(join(home, '.claude'), { recursive: true });
  const hooks = { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'exec deep-hook claude-code PreToolUse' }] }] };
  writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify({ hooks }));
  writeFileSync(join(root, 'claude-hooks.json'), JSON.stringify({ hooks }));
}

function installCodexAt(ms: number): string {
  const bin = join(home, 'bin');
  mkdirSync(bin, { recursive: true });
  const codex = join(bin, 'codex');
  writeFileSync(codex, '#!/bin/sh\necho "codex-cli 0.50.0"\n', { mode: 0o755 });
  at(codex, ms);
  process.env.PATH = bin;
  return codex;
}

function codexSessionAt(name: string, ms: number): string {
  const day = join(home, '.codex', 'sessions', '2026', '12', '20');
  mkdirSync(day, { recursive: true });
  const file = join(day, name);
  writeFileSync(file, `${JSON.stringify({ type: 'session_meta', payload: { id: name, cwd: join(home, 'work') } })}\n`);
  at(file, ms);
  return file;
}

async function codexRowText(): Promise<string | undefined> {
  doctor.stopInputsMayHaveChanged();
  await doctor.tick();
  await asks.tick();
  const shown = new Set((await asks.needsYou()).map((card) => card.ask));
  const raised = (await record.raw(`SELECT id, data FROM events WHERE kind = 'ask.created' AND json_extract(data, '$.proves') = 'doctor codex.hooks'`)) as { id: string; data: string }[];
  const row = raised.find((r) => shown.has(`ask:${r.id}`));
  if (!row) return undefined;
  const ask = JSON.parse(row.data) as { question?: string; why?: string; steps?: string[] };
  return tilded([ask.question, ask.why, ...(ask.steps ?? [])].filter((line) => typeof line === 'string').join('\n'));
}

beforeEach(async () => {
  home = realpathSync(mkdtempSync('/tmp/dh1649row-'));
  process.env.HOME = home;
  delete process.env.CODEX_HOME;
  delete process.env.CLAUDE_CONFIG_DIR;
  const now = Date.UTC(2026, 11, 21, 12);
  setUpWithoutCodex();
  record = await openRecord({ path: join(home, '.deepbuild', 'record.db'), now: () => now });
  asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  doctor = new DoctorTasks({
    root: join(home, '.deepbuild'), plant: undefined, now: () => now, raw: (sql, params) => record.raw(sql, params), loginPath: () => '', notifications: () => 'allowed', telemetry: async () => [],
    raise: (ask) => asks.raise(core, 'doctor.item', ask), cleared: (proves, item) => asks.stillFails(proves, [], item), stillFails: (proves, reasons) => asks.stillFails(proves, reasons), fixed: async () => undefined,
  });
});

afterEach(async () => {
  doctor.close();
  await record.close();
  for (const [key, value] of Object.entries(kept)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  rmSync(home, { recursive: true, force: true });
});

it(`${TAG} the Needs-you row for a Codex installed after setup reads 2 Codex sessions ran unwatched and names the two sessions since it appeared`, async () => {
  const appeared = Date.now() - 3 * 24 * HOUR;
  const earlier = 'rollout-2026-12-17T09-00-00-0198a000-0000-7000-8000-000000000001.jsonl';
  const later = ['rollout-2026-12-18T10-00-00-0198a000-0000-7000-8000-000000000002.jsonl', 'rollout-2026-12-18T11-00-00-0198a000-0000-7000-8000-000000000003.jsonl'];
  codexSessionAt(earlier, appeared - 24 * HOUR);
  installCodexAt(appeared);
  codexSessionAt(later[0]!, appeared + HOUR);
  codexSessionAt(later[1]!, appeared + 2 * HOUR);
  const text = await codexRowText();
  expect(text, `no Needs-you row for Codex, whose sessions ${later.join(', ')} ran unwatched`).toBeDefined();
  expect(text, `the row shows no count of the unwatched sessions ${later.join(', ')}: ${text}`).toContain('2 Codex sessions ran unwatched');
  for (const session of later) expect(text, `the row doesn't name ${session}, which ran unwatched: ${text}`).toContain(session);
  expect(text, `the row names ${earlier}, which ran before Codex appeared: ${text}`).not.toContain(earlier);
});
