import { copyFileSync, cpSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AC, MIB, TIMEOUT, arr, batch, build, built, cleanup, judged, live, num, obj, onMac, show, str, temp, type Built, type JsonObject, type JsonValue, type Live } from './helpers.ts';
import { DOC, DRIFT, SAVE_AT as LAB_AT, SESSION, SHOW, SLOT as LAB_SLOT, runShow, saved } from './lab.ts';
import { DUNGEON_WRITES, WRITTEN_PAGES, dungeon, migration, type Offsets, type Program } from './programs.ts';

const SAVE_AT = 1800;
const SLOT = 1;
const OLD_MIB = 32;
const NEW_MIB = 48;
const LAYOUT_V1 = '{"name":"dungeon","version":1}';
const LAYOUT_V2 = '{"name":"dungeon","version":2}';
const SAME = ['roster', 'gold', 'floor'];

let logicBuild: Built | undefined;
let shipped: Built | undefined;
let drifted: Built | undefined;
beforeAll(() => {
  if (process.platform !== 'darwin') return;
  logicBuild = build(['build', '--locked', '--bin', 'deep-logic'], 'deep-logic', 'deep-logic');
  shipped = build(['build', '--locked', '-p', SHOW, '--bin', SHOW], SHOW, `${SHOW}-full`);
  drifted = build(['build', '--locked', '-p', SHOW, '--bin', SHOW, '--features', DRIFT], SHOW, `${SHOW}-drift`);
  // deadline: three cargo builds, minutes each when cold; this bounds a hung cargo
}, 3 * TIMEOUT);
afterAll(() => {
  session?.stop();
  cleanup();
});

let session: Live | undefined;
function logic(): Live {
  session ??= live(built(logicBuild, 'deep-logic (cargo build --locked --bin deep-logic)'));
  return session;
}

interface Item { program: Program; mib: number; saves?: JsonObject }
function piece(item: Item, more: Program[] = []): JsonObject {
  const assets: JsonObject = {};
  for (const p of [item.program, ...more]) assets[p.sha] = p.b64;
  const params: JsonObject = { program: item.program.sha, writes: DUNGEON_WRITES as unknown as JsonObject, budget: { memory: item.mib } };
  if (item.saves) params['saves'] = item.saves;
  return { seed: 189, items: { dungeon: { kind: 'logic@1', params } }, assets };
}
const savesOf = (migrate?: JsonValue): JsonObject => ({ slots: 1, request: 'request', ...(migrate ? { migrate } : {}) });

interface Fixture { old: JsonObject; current: JsonObject; moved: JsonObject; bare: JsonObject; dir: string; file: string; save: Buffer; sha: string; oldProgram: Program }
let fixture: Promise<Fixture> | undefined;

async function offsets(): Promise<Offsets> {
  const zero = { request: 0, gold: 0, floor: 0, dealt: 0, roster: 0 };
  const probe = dungeon({ mib: OLD_MIB, damage: 2, layout: LAYOUT_V1, offsets: zero, saveAt: SAVE_AT });
  const reply = await logic().call({ call: 'check', piece: piece({ program: probe, mib: OLD_MIB }) });
  expect(reply['ok'], `deep-logic admits the dungeon: ${show(reply)}`).toBe(true);
  const entries = arr(obj(obj(obj(reply['items'], 'items')['dungeon'], 'items.dungeon')['layout'], 'items.dungeon.layout')['entries'], 'layout.entries').map((e) => obj(e, 'a layout entry'));
  const at = (name: string): number => {
    const e = entries.find((x) => x['region'] === 'writes' && x['name'] === name);
    expect(e, `the write region holds ${name}: ${show(entries)}`).toBeDefined();
    return num(e!['offset'], `${name}'s offset`);
  };
  return { request: at('request'), gold: at('gold'), floor: at('floor'), dealt: at('dealt'), roster: at('roster') };
}

function pagesHeld(save: Buffer): { memory: number; pages: number } {
  let p = save.indexOf(0x0a) + 1;
  const u32 = (): number => { const v = save.readUInt32LE(p); p += 4; return v; };
  expect(u32(), 'the save holds one logic item').toBe(1);
  const idLength = u32();
  p += idLength;
  p += 1 + 8;
  const memory = u32();
  return { memory, pages: u32() };
}

async function made(): Promise<Fixture> {
  const at = await offsets();
  const oldProgram = dungeon({ mib: OLD_MIB, damage: 2, layout: LAYOUT_V1, offsets: at, saveAt: SAVE_AT });
  const fixed = dungeon({ mib: OLD_MIB, damage: 3, layout: LAYOUT_V1, offsets: at, saveAt: SAVE_AT });
  const grown = dungeon({ mib: NEW_MIB, damage: 3, layout: LAYOUT_V2, offsets: at, saveAt: SAVE_AT });
  const old = piece({ program: oldProgram, mib: OLD_MIB, saves: savesOf() });
  const dir = temp('saves');
  const baked = await logic().call({ call: 'bake', piece: old, track: [], steps: SAVE_AT + 1, saves_dir: dir });
  expect(baked['ok'], `the dungeon bakes to step ${SAVE_AT}: ${show(baked)}`).toBe(true);
  const saves = arr(baked['saves'], 'the bake\'s saves').map((s) => obj(s, 'a save'));
  expect(saves.map((s) => [s['slot'], s['step']]), `the dungeon saves slot ${SLOT} at step ${SAVE_AT}`).toEqual([[SLOT, SAVE_AT]]);
  const file = str(saves[0]!['file'], 'the save\'s file');
  const save = readFileSync(file);
  expect(pagesHeld(save), `the save holds a ${OLD_MIB} MiB memory as its ${WRITTEN_PAGES} written pages`).toEqual({ memory: OLD_MIB * MIB, pages: WRITTEN_PAGES });
  const header = obj(JSON.parse(save.subarray(0, save.indexOf(0x0a)).toString('utf8')) as JsonValue, 'the save\'s header');
  const by = migration(OLD_MIB, NEW_MIB);
  const from = { layout: str(header['layout'], 'layout'), content: str(header['content'], 'content'), modules: str(header['modules'], 'modules') };
  return {
    old,
    current: piece({ program: fixed, mib: OLD_MIB, saves: savesOf() }),
    moved: piece({ program: grown, mib: NEW_MIB, saves: savesOf([{ from, by: by.sha }]) }, [by]),
    bare: piece({ program: oldProgram, mib: OLD_MIB }),
    dir,
    file,
    save,
    sha: str(saves[0]!['hash'], 'the save\'s hash'),
    oldProgram,
  };
}
const dungeonSave = (): Promise<Fixture> => (fixture ??= made());

const openCall = (p: JsonObject, dir: string): JsonObject => ({ call: 'open_save', piece: p, saves_dir: dir, slot: SLOT, track: [], steps: SAVE_AT });

describe(`${AC} the budgets of saves, on the reference Mac`, () => {
  it(`${AC} opening a save of 48 written pages of a 32 MiB memory takes under 50 ms, and a piece without saves gains no work per frame`, async (ctx) => {
    onMac(ctx);
    const f = await dungeonSave();
    const view = await logic().call({ call: 'view', piece: f.bare, track: [], span: 30 });
    const viewing = str(view['session'], `a view of the dungeon without saves: ${show(view)}`);
    let steps = 0;
    const savesNs: number[] = [];
    for (let n = 0; n < 120; n++) {
      const frame = await logic().call({ call: 'frame', session: viewing, play: true });
      steps += num(frame['steps'], `frame ${n + 1}: steps`);
      savesNs.push(num(frame['saves_ns'], `frame ${n + 1}: saves_ns`));
    }
    expect(steps, 'the frames of the view step the dungeon').toBeGreaterThan(0);
    expect(savesNs.filter((ns) => ns !== 0), 'a piece without saves spends no time on saves in any frame (saves_ns)').toEqual([]);
    await judged(ctx, `opening slot ${SLOT}'s save of ${WRITTEN_PAGES} written pages of a ${OLD_MIB} MiB memory, the mean open_ns of the opens in each run`, 50, () => batch(3, async () => {
      const reply = await logic().call(openCall(f.old, f.dir));
      expect(reply['ok'], `the save opens: ${show(reply)}`).toBe(true);
      expect(obj(reply['opened'], 'opened')['via'], 'it opens straight, under the program that wrote it').toBe('straight');
      return num(reply['open_ns'], 'open_ns') / 1e6;
    }));
    // deadline: bounds a hung deep-logic; the five judged runs take seconds
  }, TIMEOUT);

  it(`${AC} logic.layout over one fixture save and 60 steps takes under 2 s`, async (ctx) => {
    onMac(ctx);
    const f = await dungeonSave();
    const assets = { ...obj(f.current['assets'], 'assets'), [f.sha]: f.save.toString('base64'), [f.oldProgram.sha]: f.oldProgram.b64 };
    const call: JsonObject = { call: 'layout', piece: { ...f.current, assets }, saves: [f.sha], steps: 60, same: SAME };
    await judged(ctx, 'logic.layout over one fixture save of the dungeon and 60 steps, the mean wall time of the calls in each run', 2000, () => batch(1, async () => {
      const started = performance.now();
      const reply = await logic().call(call);
      const ms = performance.now() - started;
      expect([reply['kind'], reply['verdict']], `logic.layout passes the damage fix: ${show(reply, 3000)}`).toEqual(['logic.layout', 'PASS']);
      return ms;
    }));
    // deadline: bounds a hung deep-logic; the five judged runs take seconds
  }, TIMEOUT);

  it(`${AC} a migration of 32 MiB takes under 1 s`, async (ctx) => {
    onMac(ctx);
    const f = await dungeonSave();
    await judged(ctx, `a migration of the dungeon's ${OLD_MIB} MiB save to a ${NEW_MIB} MiB layout, the mean migration ns of the opens in each run`, 1000, () => batch(1, async () => {
      const dir = temp('migrate');
      copyFileSync(f.file, join(dir, basename(f.file)));
      const reply = await logic().call(openCall(f.moved, dir));
      rmSync(dir, { recursive: true, force: true });
      expect(reply['ok'], `the save opens through its migration: ${show(reply)}`).toBe(true);
      expect(obj(reply['opened'], 'opened')['via'], 'it opens through the migration').toBe('migration');
      return num(obj(reply['migration'], 'migration')['ns'], 'migration.ns') / 1e6;
    }));
    // deadline: bounds a hung deep-logic; the five judged runs take seconds
  }, TIMEOUT);

  it(`${AC} re-deriving the lab's 1,800-step save takes under 5 s`, async (ctx) => {
    onMac(ctx);
    const l = saved(built(shipped, `${SHOW} (full set)`));
    const bin = built(drifted, `${SHOW} --features ${DRIFT}`);
    await judged(ctx, `re-deriving the lab's step-${LAB_AT} save in the build whose physics implementation differs, its rederive_ns`, 5000, async () => {
      const dir = temp('rederive');
      cpSync(l.saves, dir, { recursive: true });
      const [, opened] = runShow(bin, l.evidence, [
        { call: 'deep_show', session: SESSION, doc: DOC, document: l.doc, include: ['issues'] },
        { call: 'open_save', doc: DOC, slot: LAB_SLOT, steps: LAB_AT, saves_dir: dir },
      ], 'the lab opened by the build whose physics implementation differs');
      rmSync(dir, { recursive: true, force: true });
      expect(opened!['ok'], `the save is re-derived and opened: ${show(opened)}`).toBe(true);
      expect(obj(opened!['opened'], 'opened')['via'], 'it opens as the re-derived save').toBe('rederived');
      return num(opened!['rederive_ns'], 'rederive_ns') / 1e6;
    });
    // deadline: bounds a hung deep-show; six runs take a minute or two
  }, TIMEOUT);
});
