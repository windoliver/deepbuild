import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { openAsks, type Asks } from '@deepbuild/asks';
import { openRecord, type Connection, type RecordStore } from '@deepbuild/record';
import { setTakenOut } from '../src/codex-settings.js';
import { DoctorTasks } from '../src/doctor-tasks.js';

const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const kept = { ...process.env };
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1649w-')));
let now = Date.now();
let record: RecordStore | undefined;
let doctor: DoctorTasks | undefined;

const freshHome = async (): Promise<{ root: string; asks: Asks; fixed: unknown[]; reasons: string[][] }> => {
  doctor?.close();
  await record?.close();
  const home = mkdtempSync(join(tmp, 'home-'));
  const root = join(home, '.deepbuild');
  const bin = join(home, 'bin');
  for (const dir of [root, bin, join(home, '.codex'), join(home, '.claude')]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(bin, 'codex'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(bin, 'codex'), 0o755);
  writeFileSync(join(root, 'claude-hooks.json'), JSON.stringify({ hooks: {} }));
  for (const name of Object.keys(process.env)) if (/^(DEEP_|CLAUDE|CODEX|XDG_)/.test(name)) delete process.env[name];
  Object.assign(process.env, { HOME: home, PATH: `${bin}:/usr/bin:/bin` });
  record = await openRecord({ path: join(root, 'record.db'), now: () => now });
  const asks = await openAsks({ record, now: () => now, deliver: () => undefined });
  const fixed: unknown[] = [];
  const reasons: string[][] = [];
  doctor = new DoctorTasks({
    root, plant: undefined, now: () => now, raw: (sql, params) => record!.raw(sql, params), loginPath: () => '', notifications: () => 'allowed', telemetry: async () => [],
    raise: (ask) => asks.raise(core, 'doctor.item', ask), cleared: (proves, item) => asks.stillFails(proves, [], item),
    stillFails: (proves, r) => { reasons.push(r); return asks.stillFails(proves, r); }, fixed: async (f) => { fixed.push(f); },
  });
  return { root, asks, fixed, reasons };
};

const codexHandle = async (asks: Asks): Promise<string> => {
  now += 1000;
  doctor!.stopInputsMayHaveChanged();
  await doctor!.tick();
  const rows = (await record!.raw(`SELECT id FROM events WHERE kind = 'ask.created' AND json_extract(data, '$.proves') = 'doctor codex.hooks'`)) as { id: string }[];
  const open = (await asks.needsYou()).map((c) => c.ask);
  const handle = rows.map((r) => `ask:${r.id}`).find((h) => open.includes(h));
  expect(handle, 'no open Codex row with Codex on PATH and not set up').toBeDefined();
  return handle!;
};

beforeEach(() => { now += 60_000; });

afterAll(async () => {
  doctor?.close();
  await record?.close();
  for (const name of Object.keys(process.env)) if (!(name in kept)) delete process.env[name];
  Object.assign(process.env, kept);
  rmSync(tmp, { recursive: true, force: true });
});

it('a Codex press after you took DeepBuild out of Codex reads as a fix that did not work and says why on its card', async () => {
  const { root, asks, fixed, reasons } = await freshHome();
  const handle = await codexHandle(asks);
  setTakenOut(root, true);
  const pressed = await doctor!.fix(handle);
  expect(pressed).toMatchObject({ item: 'codex.hooks', result: 'still_failing', changed: [] });
  expect(fixed).toMatchObject([{ item: 'codex.hooks', result: 'still_failing' }]);
  expect(reasons.flat().join('\n')).toMatch(/didn't work: you took DeepBuild out of Codex/);
});

it("a Codex press that finds no deep-hook reads as a fix that did not work, even once Claude Code's setup record is gone", async () => {
  const { root, asks, fixed, reasons } = await freshHome();
  const handle = await codexHandle(asks);
  rmSync(join(root, 'claude-hooks.json'));
  const pressed = await doctor!.fix(handle);
  expect(pressed).toMatchObject({ item: 'codex.hooks', result: 'still_failing' });
  expect(fixed).toMatchObject([{ item: 'codex.hooks', result: 'still_failing' }]);
  expect(reasons.flat().join('\n')).toMatch(/didn't work: no deep-hook is installed/);
});
