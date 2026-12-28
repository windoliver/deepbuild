import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';

export type Obj = { [key: string]: any };
export type { CheckResult };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

export const AC = {
  1: 'AC1 #3991.c809fa9e',
  2: 'AC2 #3991.97e2dae9',
} as const;

export const TIMEOUT = 5_400_000;
const DEADLINE = 3_600_000;
export const REFERENCE: [number, number] = [1512, 982];
export const DEVICES = ['keys', 'pad', 'touch'] as const;
export type Device = (typeof DEVICES)[number];

export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

const made: string[] = [];
function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-3991-oracle-${tag}-`)));
  made.push(dir);
  return dir;
}
const children: ChildProcess[] = [];
const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const c of children.splice(0)) if (c.exitCode === null && c.signalCode === null && c.pid) try { process.kill(c.pid, 'SIGKILL'); } catch { void 0; }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

let driveBuilt: { bin: string; error: string } | undefined;
function driveBin(): string {
  if (!driveBuilt) {
    const bin = join(tempDir('bin'), 'deep-drive');
    const args = ['cargo', 'build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'];
    const run = spawnSync(join(REPO, 'scripts', 'lease'), args, {
      cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
    });
    const tail = (run.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking waiting|Downloaded|Downloading|Finished|^warning/.test(l)).join('\n').slice(-3000);
    const error = run.error ? `scripts/lease could not run: ${run.error.message}` : run.status === 0 ? '' : `scripts/lease ${args.join(' ')} exited ${run.status}: ${tail}`;
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-drive'), bin);
    driveBuilt = { bin, error };
  }
  if (/cargo: (command )?not found|No such file or directory.*cargo/.test(driveBuilt.error)) throw Error(`BLOCKED: this machine has no cargo (${driveBuilt.error}); this is not a pass`);
  expect(driveBuilt.error, 'deep-drive builds with env-plants under scripts/lease').toBe('');
  return driveBuilt.bin;
}

class Replica {
  private buffer = '';
  private readonly waiting: ((line: Obj) => void)[] = [];
  private exited = false;
  private readonly stderr: string[] = [];
  private constructor(readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let line: Obj;
        try { line = JSON.parse(text) as Obj; } catch { line = { unparsed: text.slice(0, 400) }; }
        this.waiting.shift()?.(line);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.stderr.push(d); if (this.stderr.length > 200) this.stderr.shift(); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true, stderr: this.log() }); });
  }
  log(): string { return this.stderr.join('').slice(-2000); }
  static async start(bin: string): Promise<Replica> {
    const dir = tempDir('replica');
    const out = join(dir, 'out');
    const home = join(dir, 'home');
    mkdirSync(out, { recursive: true });
    mkdirSync(home, { recursive: true });
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: home };
    delete env['DEEP_DRIVE_PLANT'];
    const child = spawn(bin, ['--out', out], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(child);
    const r = new Replica(child);
    const first = await r.next(300_000);
    expect(first['ready'], `deep-drive says {"ready": true}: ${show(first, 400)} ${r.log()}`).toBe(true);
    return r;
  }
  private next(ms: number): Promise<Obj> {
    if (this.exited) return Promise.resolve({ exited: true, stderr: this.log() });
    return new Promise((done) => {
      const timer = setTimeout(() => done({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); done(line); });
    });
  }
  async call(line: Obj, ms = 3_000_000): Promise<Obj> {
    const answer = this.next(ms);
    this.child.stdin!.write(`${JSON.stringify(line)}\n`);
    const reply = await answer;
    if (reply['exited'] || reply['timedOut'] || reply['unparsed'] !== undefined) throw Error(`deep-drive gave no JSON reply to ${String(line['call'])}: ${show(reply, 600)}`);
    return reply;
  }
}

export const PIECE = '01JB3991R000000000000000001@1';
export interface Played { call: Obj; reply: Obj }
export interface Hub { host: Obj; log: Played[] }

async function openHub(document: Obj, assets: Record<string, string>): Promise<Hub> {
  const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
  const manifest = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  expect(manifest['checks'], 'the playtest plug-in declares shell.journeys').toContain('shell.journeys');
  const replica = await Replica.start(driveBin());
  const log: Played[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  const hub = (c: Obj): Promise<Obj> => {
    const { call: _call, piece, ...run } = c;
    if (String(piece) !== PIECE) return Promise.resolve({ ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this test's hub` } });
    const next = queue.then(async () => {
      const reply = await replica.call({ call: 'play', document, assets, ...run });
      log.push({ call: run, reply });
      return reply;
    });
    queue = next.catch(() => undefined);
    return next;
  };
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const dir = tempDir('hub');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const release = [{ id: 'deepbuild/playtest', version: String(manifest['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, release, now: Date.now, replica: hub,
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: [PIECE.split('@')[0]] } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `deepbuild/playtest passes conformance: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `deepbuild/playtest loads in the hub: ${show(load)}`).toBe('hub');
  return { host, log };
}

let opened: Promise<Hub> | undefined;
export function fixtureHub(): Promise<Hub> {
  return (opened ??= openHub(shellDocument(), { [LEVEL_PROGRAM_SHA]: LEVEL_PROGRAM.toString('base64') }));
}

export type Move = { activate: string } | { back: true };
export async function runJourneys(hub: Hub, journeys: ('layout' | 'moves')[], moves: Move[] = []): Promise<{ result: CheckResult; plays: Played[] }> {
  const from = hub.log.length;
  const play = { piece: PIECE, seed: 3991, journeys, devices: [...DEVICES], sizes: [REFERENCE], budget: 30, ...(moves.length ? { moves } : {}) };
  const spec = { kind: 'shell.journeys', runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play };
  const result = (await hub.host['runCheck']('shell.journeys', spec, { checkout: tempDir('checkout'), deadline: DEADLINE })) as CheckResult;
  return { result, plays: hub.log.slice(from) };
}
export function passed(r: CheckResult, what: string): void {
  const said = `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 3000) || '(none)'}`;
  expect(r.outcome, `${what}: ${said}`).toBe('passed');
  expect(r.testsRun, `${what} counts the runs it played`).toBeGreaterThan(0);
}

export interface Row { step: number; screen: string | null; layers: string[]; focus: string | null; focusStack: { screen: string; control: string }[]; focusScreen: string | null; hash: string }
export interface Answer { rows: Row[]; boxes: Record<string, Record<string, number[] | null>> }
const nameOf = (v: unknown): string | null => {
  if (typeof v === 'number') return v >= 0 ? (SCREEN_ORDER[v] ?? `#${v}`) : null;
  if (typeof v === 'string' && v !== 'none') return v;
  return null;
};
export function answerOf(plays: Played[], journey: string, device: Device): Answer {
  const p = plays.find((x) => x.call['shell']?.['journey'] === journey && x.call['shell']?.['device'] === device);
  expect(p, `the ${journey} journey was played in the replica with ${device}`).toBeDefined();
  expect(p!.reply['ok'], `${journey} with ${device}: the play answers ok: ${show(p!.reply, 1200)}`).toBe(true);
  const s = p!.reply['shell'] as Obj;
  expect(s?.['refused'] ?? null, `${journey} with ${device}: the replica refuses nothing`).toBeNull();
  const rows: Row[] = ((s['steps'] ?? []) as Obj[]).map((r) => ({
    step: Number(r['step']), screen: nameOf(r['screen']),
    layers: (Array.isArray(r['layers']) ? r['layers'] : []).map((x: unknown) => nameOf(x) ?? String(x)),
    focus: typeof r['focus'] === 'string' && r['focus'] !== 'none' ? r['focus'] : null,
    focusStack: (Array.isArray(r['focus_stack']) ? r['focus_stack'] : []).map((e: Obj) => ({ screen: nameOf(e?.['screen']) ?? String(e?.['screen']), control: String(e?.['control']) })),
    focusScreen: nameOf(r['focus_screen']), hash: String(r['hash']),
  }));
  const boxes = Object.fromEntries(Object.entries((s['screens'] ?? {}) as Obj).map(([name, v]) => [nameOf(name) ?? name,
    Object.fromEntries(Object.entries((v?.['controls'] ?? {}) as Obj).map(([id, c]) => [id, Array.isArray(c?.['box']) ? (c['box'] as unknown[]).map(Number) : null]))]));
  return { rows, boxes };
}
export const layerPhases = (rows: Row[]): string[][] => rows.reduce<string[][]>((out, r) => (show(out.at(-1)) === show(r.layers) ? out : [...out, r.layers]), []);

export function letterboxed(box: number[], size: [number, number]): number[] {
  const s = Math.min(size[0] / DOC_SIZE[0], size[1] / DOC_SIZE[1]);
  return [box[0]! * s + (size[0] - DOC_SIZE[0] * s) / 2, box[1]! * s + (size[1] - DOC_SIZE[1] * s) / 2, box[2]! * s, box[3]! * s];
}

const DOC_SIZE: [number, number] = [1280, 720];
export const SLOTS = 100;
export const LIST_BOX = [340, 80, 600, 480];
export const ROW_HEIGHT = 48;
export const CLOSE_BOX = [540, 600, 200, 64];
export const slot = (k: number): string => `slot_${k}`;
export const EXTRA_SCREENS = ['hud', 'inspect', 'inventory'] as const;
const SCREEN_ORDER = ['title', 'settings', 'levels', 'pause', 'game_over', 'credits', ...EXTRA_SCREENS];

const nameBytes = (s: string): number[] => [s.length, ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, body.length, ...body];
const LEVEL_PROGRAM = Buffer.from([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  ...section(1, [1, 0x60, 1, 0x7e, 0]),
  ...section(3, [2, 0, 0]),
  ...section(5, [1, 1, 1, 1]),
  ...section(6, [2, 0x7f, 0, 0x41, 0, 0x0b, 0x7f, 0, 0x41, 0x80, 0xc0, 0x00, 0x0b]),
  ...section(7, [5, ...nameBytes('memory'), 2, 0, ...nameBytes('reads_at'), 3, 0, ...nameBytes('writes_at'), 3, 1, ...nameBytes('init'), 0, 0, ...nameBytes('step'), 0, 1]),
  ...section(10, [2, 2, 0, 0x0b, 2, 0, 0x0b]),
]);
const LEVEL_PROGRAM_SHA = sha256(LEVEL_PROGRAM);

let order = 0;
const nextOrder = (): string => `a${String(order++).padStart(4, '0')}`;
const rect = (id: string, box: number[], role: string): Obj => ({ id, kind: 'rect@1', name: id, order: nextOrder(), params: { box, radius: 8, paint: { fill: { role } } } });
const label = (id: string, words: string, box: number[]): Obj => ({
  id, kind: 'text@1', name: id, order: nextOrder(),
  params: { text: words, font: 'body', size: 24, box: { w: box[2]! - 40, h: 32 }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
  at: { pos: [box[0]! + 20, box[1]! + (box[3]! - 32) / 2, 0] },
});
const board = (title: string, items: Obj[], more: Obj = {}): Obj => ({
  format: 1, profile: 'board', title, description: `${title}, in the #3991 Oracle lane's fixture shell.`, seed: 3991, size: DOC_SIZE,
  items: Object.fromEntries(items.map((i) => [String(i['id']), i])), ...more,
});
interface Button { id: string; words: string; box: number[]; does?: unknown }
function screen(title: string, buttons: Button[], more: Obj = {}, extra: Obj[] = [], controls: Obj = {}, docMore: Obj = {}): Obj {
  const items: Obj[] = [...extra];
  for (const b of buttons) items.push(rect(b.id, b.box, 'raised'), label(`${b.id}_label`, b.words, b.box));
  return {
    doc: board(title, items, docMore),
    controls: { ...controls, ...Object.fromEntries(buttons.map((b) => [b.id, { kind: 'press', item: b.id, text: `${b.id}_label`, ...(b.does === undefined ? {} : { does: b.does }) }])) },
    prompts: {},
    ...more,
  };
}

export function shellDocument(): Obj {
  order = 0;
  const at = (x: number, y: number, w = 300, h = 64): number[] => [x, y, w, h];
  const list = { id: 'inventory_list', kind: 'ui.scroll@1', name: 'inventory_list', order: nextOrder(), params: { box: LIST_BOX, rows: { count: SLOTS, height: ROW_HEIGHT } } };
  const slots = Object.fromEntries(Array.from({ length: SLOTS }, (_, k) => [slot(k), { kind: 'press', item: 'inventory_list', row: k, does: { go: 'inspect' } }]));
  const screens: Obj = {
    title: screen('Title', [{ id: 'hud_button', words: 'Play', box: at(490, 300), does: { go: 'hud' } }]),
    settings: screen('Settings', [{ id: 'settings_back', words: 'Back', box: at(490, 300), does: 'back' }]),
    levels: screen('Levels', [{ id: 'level_1_button', words: 'Level 1', box: at(490, 220), does: { start: 0 } }, { id: 'levels_back', words: 'Back', box: at(490, 320), does: 'back' }]),
    pause: screen('Pause', [{ id: 'resume_button', words: 'Resume', box: at(490, 220), does: 'resume' }, { id: 'leave_button', words: 'Leave', box: at(490, 320), does: 'back' }]),
    game_over: screen('Game over', [{ id: 'game_over_title_button', words: 'Title', box: at(490, 300), does: { go: 'title' } }], { back: 'title' }),
    credits: screen('Credits', [{ id: 'credits_back', words: 'Back', box: at(490, 560), does: 'back' }], { ends: 60 }),
    hud: screen('HUD', [
      { id: 'inventory_button', words: 'Inventory', box: at(60, 40), does: { go: 'inventory' } },
      { id: 'map_button', words: 'Map', box: CLOSE_BOX, does: { go: 'settings' } },
    ]),
    inspect: screen('Item Inspect', [{ id: 'inspect_back', words: 'Back', box: at(490, 600), does: 'back' }], { modal: true }, [rect('inspect_panel', [340, 80, 600, 600], 'ground')]),
    inventory: screen('Inventory', [{ id: 'close_button', words: 'Close', box: CLOSE_BOX, does: 'back' }], { modal: true }, [list], slots, { requires: { modules: { input: '^1' } } }),
  };
  const level = board('Level 1', [{ id: 'l1', kind: 'logic@1', name: 'Level 1 rules', order: nextOrder(), params: { program: LEVEL_PROGRAM_SHA, step_rate: 60, reads: [], writes: { done: { type: 'i32', count: 1 } } } }], {
    assets: { level_1_rules: { sha256: LEVEL_PROGRAM_SHA, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #3991 Oracle lane at test time.' } } },
  });
  return board('Inventory fixture shell', [{
    id: 'game', kind: 'shell@1', name: 'Inventory fixture shell', order: nextOrder(),
    params: {
      screens,
      levels: [{ doc: level, name: 'level 1', done: 'l1.done' }],
      unlocked: [0],
      transition: { kind: 'cut', steps: 1 },
      settings: { text_size: [100], reduced_motion: false, volume: { master: 0 }, bindings: {}, toggle: [] },
      pause: { keys: ['Escape'], pad: ['start'], button: { corner: 'top_right', size: 48 } },
    },
  }]);
}
