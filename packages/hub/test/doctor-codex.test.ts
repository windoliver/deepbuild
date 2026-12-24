import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openAsks, type Asks } from '@deepbuild/asks';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { DoctorTasks } from '../src/doctor-tasks.js';

const HOUR = 3_600_000;
const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const before = { HOME: process.env.HOME, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR, CODEX_HOME: process.env.CODEX_HOME };

let home: string;
let now: number;
let record: RecordStore;
let doctor: DoctorTasks;

beforeEach(async () => {
  home = realpathSync(mkdtempSync('/tmp/deep-codex-'));
  const bin = join(home, 'bin');
  process.env.HOME = home;
  process.env.PATH = [bin, '/usr/bin', '/bin'].join(delimiter);
  delete process.env.CLAUDE_CONFIG_DIR;
  delete process.env.CODEX_HOME;
  const root = join(home, '.deepbuild');
  for (const dir of [bin, root, join(home, '.claude')]) mkdirSync(dir);
  writeFileSync(join(bin, 'codex'), '#!/bin/sh\necho codex-cli 0.160.0\n');
  chmodSync(join(bin, 'codex'), 0o755);
  now = Date.now();
  record = await openRecord({ path: join(root, 'record.db'), now: () => now });
  const asks: Asks = await openAsks({ record, now: () => now, deliver: () => undefined });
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

const setUp = (): void => writeFileSync(join(home, '.deepbuild', 'claude-hooks.json'), JSON.stringify({ hooks: {} }));
const sessionRan = (): void => {
  const day = join(home, '.codex', 'sessions', '2026', '12', '22');
  mkdirSync(day, { recursive: true });
  writeFileSync(join(day, 'rollout-a.jsonl'), '{}\n');
  utimesSync(join(day, 'rollout-a.jsonl'), Date.now() / 1000 + 60, Date.now() / 1000 + 60);
};
interface Raised { question: string; why: string; fix?: { changes: string } }
const aboutCodex = async (): Promise<Raised[]> => (await record.raw(`SELECT data FROM events WHERE kind = 'ask.created' AND json_extract(data, '$.proves') = 'doctor codex.hooks' ORDER BY log_pos`) as { data: string }[]).map((r) => JSON.parse(r.data) as Raised);

it('a Codex you installed and never used asks you nothing', async () => {
  setUp();
  await doctor.tick();
  expect(await aboutCodex()).toEqual([]);
});

it('before Set up, no question stands beside it about Codex', async () => {
  sessionRan();
  await doctor.tick();
  expect(await aboutCodex()).toEqual([]);
});

it('a Codex session nothing watched raises one question, which says why and what Fix changes', async () => {
  setUp();
  await doctor.tick();
  sessionRan();
  now += HOUR;
  await doctor.tick();
  const asked = await aboutCodex();
  expect(asked.map((a) => a.question)).toEqual(["DeepBuild can't check Codex's work: Codex came after Set up, so its sessions run unwatched."]);
  expect(asked[0]!.why).toContain('1 Codex session ran unwatched');
  expect(asked[0]!.fix?.changes).toContain("go into Codex's settings beside yours");
});
