import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import register from '../../../packages/checks/playtest/index.ts';
import { ARRAYS, DAILY, GAME, KEYS, RULES, SEED, gameOf, layoutProbe, type Action, type Game, type Obj, type Offsets } from './game.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const SIZE: [number, number] = [1512, 982];
export const AC = {
  1: 'AC1 #6009.f2969d32', 2: 'AC2 #6009.6d50f928', 3: 'AC3 #6009.166a2a93',
  4: 'AC4 #6009.8101da65', 5: 'AC5 #6009.416a45fc', 6: 'AC6 #6009.9b46131d',
} as const;
export const PLANT = {
  adds_offset: 'daily-adds-offset', rereads_day: 'daily-rereads-day-at-replay', keeps_better: 'daily-keeps-better-run',
  back_resets_streak: 'daily-back-resets-streak', outside_profile: 'daily-outside-profile',
} as const;

const redact = (s: string): string => s.replaceAll(homedir(), '~');
export const show = (v: unknown, n = 1200): string => redact((JSON.stringify(v) ?? 'undefined').slice(0, n));
export const none = (failures: readonly string[], what: string): void => expect(failures.slice(0, 12), `${what}: ${failures.length} failures`).toEqual([]);
export const once = <T>(make: () => T): (() => T) => { let made: { value: T } | undefined; return () => (made ??= { value: make() }).value; };

const folders: string[] = [];
const children: ChildProcess[] = [];
export const closers: (() => Promise<unknown>)[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-6009-${tag}-`)));
  folders.push(dir);
  return dir;
}
export async function stopped(child: ChildProcess, group = false): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  const exited = new Promise((done) => child.once('exit', done));
  try { process.kill(group ? -child.pid : child.pid, 'SIGKILL'); } catch { return; }
  await exited;
}
afterAll(async () => {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const child of children.splice(0)) await stopped(child);
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}, TIMEOUT);

const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const RUST_BINS = [join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin'), join(homedir(), '.cargo', 'bin')].filter((dir) => existsSync(dir));
export function built(name: string, args: string[]): string {
  const env = { ...process.env, PATH: [...RUST_BINS, process.env['PATH'] ?? ''].join(':'), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', ['build', '--locked', ...args, '--bin', name], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (run.status !== 0) expect.fail(`BLOCKED: ${name} did not build, which is not a pass: ${redact((run.error?.message ?? run.stderr).slice(-2000))}`);
  const bin = join(tempDir('bin'), name);
  copyFileSync(join(TARGET, 'debug', name), bin);
  return bin;
}
const logicBin = once(() => built('deep-logic', ['-p', 'deep-logic']));
const driveBin = once(() => built('deep-drive', ['-p', 'deep-replica', '--features', 'env-plants']));

const offsets = once((): Offsets => {
  const run = spawnSync(logicBin(), [], { cwd: REPO, input: `${JSON.stringify({ call: 'check', piece: layoutProbe() })}\n`, encoding: 'utf8', maxBuffer: 1 << 28 });
  const reply = JSON.parse((run.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as Obj | null;
  expect(reply?.['ok'], `the logic module admits the level's rules: ${show(reply)}`).toBe(true);
  const entries = reply!['items'][RULES]['layout']['entries'] as Obj[];
  return (region, name) => {
    const entry = entries.find((e) => e['region'] === region && e['name'] === name);
    expect(entry, `the rules' region map has ${region} ${name}: ${show(entries)}`).toBeDefined();
    return Number(entry!['offset']);
  };
});
export const gameWith = (daily: Obj): Game => gameOf(offsets(), daily);
export const game = once(() => gameWith(DAILY));

export const DAY_SECONDS = 86_400;
export const noonOf = (day: number): number => day * DAY_SECONDS + DAY_SECONDS / 2;
export interface Clock { start: number; offset?: number; jumps?: { at: number; by: number }[] }
export interface Row {
  step: number; screen: string | null; level: number; level_step: number; focus: string | null; values: Record<string, unknown[]> | null; level_hash: string | null; hash: string;
}
export interface Track { level: number; entries: Obj[]; steps: number }
export interface Answer { rows: Row[]; tracks: Track[]; track: Obj[]; profiles: Obj[]; refused: Obj | null }
interface Launch { inputs: Obj[]; steps: number; clock: Clock; store?: string; launch?: 'first' | 'relaunch' | 'fresh'; size?: readonly number[] }

export class Replica {
  private last: Promise<unknown> = Promise.resolve();
  private constructor(private readonly child: ChildProcess, private readonly lines: AsyncIterator<string>) {}
  static async start(plant?: string): Promise<Replica> {
    const dir = tempDir('replica');
    mkdirSync(join(dir, 'home'));
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: join(dir, 'home') };
    delete env['DEEP_DRIVE_PLANT'];
    if (plant) env['DEEP_DRIVE_PLANT'] = plant;
    const child = spawn(driveBin(), ['--out', dir], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'ignore'] });
    children.push(child);
    child.stdin.on('error', () => undefined);
    const replica = new Replica(child, createInterface({ input: child.stdout })[Symbol.asyncIterator]());
    const ready = await replica.next();
    expect(ready['ready'], `the replica starts${plant ? ` with the planted program ${plant}` : ''}: ${show(ready)}`).toBe(true);
    return replica;
  }
  private async next(): Promise<Obj> {
    const line = await this.lines.next();
    return line.done ? { exited: true } : JSON.parse(line.value) as Obj;
  }
  call(run: Obj, on: Game = game()): Promise<Obj> {
    const assets = Object.fromEntries([...on.files].map(([sha, bytes]) => [sha, bytes.toString('base64')]));
    const reply = this.last.then(() => {
      this.child.stdin!.write(`${JSON.stringify({ call: 'play', document: on.document, assets, seed: SEED, ...run })}\n`);
      return this.next();
    });
    this.last = reply;
    return reply;
  }
  async launch({ inputs, steps, clock, store, launch, size = SIZE }: Launch, on: Game = game()): Promise<Answer> {
    const reply = await this.call({ clock, shell: { journey: 'inputs', inputs, steps, size, ...(store ? { store } : {}), ...(launch ? { launch } : {}) } }, on);
    const shell = reply['shell'] as Obj | undefined;
    expect(Array.isArray(shell?.['steps']), `the replica plays the shell: ${show(reply)}`).toBe(true);
    return { rows: shell!['steps'], tracks: shell!['level_tracks'] ?? [], track: shell!['track'] ?? [], profiles: shell!['profiles'] ?? [], refused: shell!['refused'] ?? null };
  }
  async play(launch: Launch): Promise<Answer> {
    const answer = await this.launch(launch);
    expect([answer.refused, answer.rows.length], `the replica admits the shell with its daily level and runs ${launch.steps} steps`).toEqual([null, launch.steps]);
    return answer;
  }
  async replayAlone(track: Track, steps: number, clock: Clock): Promise<Obj> {
    const reply = await this.call({ clock, track: track.entries, shell: { journey: 'replay', of: track.level, steps, values: ARRAYS } });
    expect(reply['shell']?.['final'], `the level's track replays with no shell: ${show(reply)}`).toMatch(/^[0-9a-f]{16,64}$/);
    return reply['shell'] as Obj;
  }
}
export const replica = once(() => Replica.start());

export interface DayPlay { day: number; hits: number; ends: 'finish' | 'fall' }
const SLOT = 40;
const press = (step: number, key: string): Obj => ({ step, key });
export const enterDaily = (at: number): Obj[] => [press(at, 'ArrowDown'), press(at + 2, 'Enter')];
export const act = (at: number, action: Action): Obj => press(at, KEYS[action]);
export function scheduled(plays: readonly DayPlay[]): { inputs: Obj[]; steps: number; clock: Clock } {
  return {
    inputs: plays.flatMap(({ hits, ends }, i) => [...enterDaily(i * SLOT + 8), ...Array.from({ length: hits }, (_, n) => act(i * SLOT + 20 + n, 'hit')), act(i * SLOT + 28, ends)]),
    steps: plays.length * SLOT,
    clock: { start: noonOf(plays[0]!.day), jumps: plays.slice(1).map(({ day }, i) => ({ at: (i + 1) * SLOT, by: (day - plays[i]!.day) * DAY_SECONDS })).filter((j) => j.by !== 0) },
  };
}
export const rowAfter = (rows: readonly Row[], play: number): Row => rows[(play + 1) * SLOT - 1]!;

const list = (v: unknown): number[] => (Array.isArray(v) ? v : [v]).map(Number);
export const DAILY_NAMES = ['daily_day', 'daily_streak', 'daily_best', 'daily_days', 'daily_scores', 'daily_won'] as const;
export interface Kept { day: number; streak: number; best: number; results: [day: number, score: number, won: number][] }
export const NOTHING_KEPT: Kept = { day: -1, streak: 0, best: 0, results: [] };
export function keptIn(holder: object, what: string): Kept {
  const arrays = holder as Record<string, unknown>;
  const [day, streak, best, days, scores, won] = DAILY_NAMES.map((name) => list(arrays[name]));
  expect([day, streak, best, days, scores, won].map((a) => a!.length), `${what} holds the shell's daily arrays, ${DAILY_NAMES.join(', ')}`).toEqual([1, 1, 1, 64, 64, 64]);
  return { day: day![0]!, streak: streak![0]!, best: best![0]!, results: days!.map((d, i): [number, number, number] => [d, scores![i]!, won![i]!]).filter(([d]) => d > 0) };
}
export const resultOf = ({ day, hits, ends }: DayPlay): [number, number, number] => [day, hits, ends === 'finish' ? 1 : 0];

export const dayEntries = (track: Track | undefined): unknown[] => (track?.entries ?? []).filter((e) => 'daily' in e).map((e) => [e['t'], e['daily']]);
export const levelRow = (rows: readonly Row[], levelStep: number): Row | undefined => rows.find((r) => r.level === 0 && r.level_step === levelStep + 1);

export interface CheckedRun { clock: Clock; actions: Partial<Record<Action, number[]>> }
export interface Checked { outcome: string; failures: string[] }
export async function checkDaily(on: Replica, runs: readonly CheckedRun[], played: Game = game()): Promise<Checked> {
  let check: ((spec: Obj, ctx: Obj) => Promise<Obj>) | undefined;
  register({
    registerCheck: (kind: string, run: (spec: Obj, ctx: Obj) => Promise<Obj>) => { if (kind === 'shell.journeys') check = run; },
    canvas: {
      play: async (_piece: string, run: Obj) => {
        const reply = await on.call(run, played);
        if (!reply['shell']) throw Error(show(reply));
        return reply;
      },
    },
    source: { ask: async () => ({ status: null, body: '' }) },
  } as never);
  const result = await check!({ kind: 'shell.journeys', play: { piece: `${GAME.doc}@1`, seed: SEED, journeys: ['daily'], devices: ['keys'], sizes: [SIZE], level: { span: 200 }, daily: { runs } } }, {});
  return { outcome: String(result['outcome']), failures: (result['failures'] as Obj[]).map((f) => String(f['message'])) };
}
export const checkedDay = (day: number, hits = 1): CheckedRun => ({ clock: { start: noonOf(day) }, actions: { hit: Array.from({ length: hits }, (_, i) => 5 + i), finish: [20] } });

const numeral = (n: number): RegExp => new RegExp(`(^|[^0-9])${String(n).replace(/(\d)(?=(\d{3})+$)/g, '$1,?')}($|[^0-9])`);
export const naming = { day: numeral, minutes: numeral, step: (k: number): RegExp => new RegExp(`\\bstep ${k}\\b`), dailyArray: new RegExp(`\\b(${DAILY_NAMES.join('|')})\\b`) };
export async function failsOnlyPlanted(plant: string, runs: readonly CheckedRun[], named: readonly RegExp[]): Promise<void> {
  const clean = await checkDaily(await replica(), runs);
  expect([clean.outcome, clean.failures], 'the daily journey passes on the shipped program').toEqual(['passed', []]);
  const planted = await checkDaily(await Replica.start(plant), runs);
  expect(planted.outcome, `the daily journey fails on ${plant}`).toBe('failed');
  expect(planted.failures.some((f) => [/shell\.daily/, ...named].every((n) => n.test(f))), `a shell.daily failure of ${plant} matches ${named.map(String).join(' and ')}:\n  ${planted.failures.slice(0, 8).join('\n  ')}`).toBe(true);
}
