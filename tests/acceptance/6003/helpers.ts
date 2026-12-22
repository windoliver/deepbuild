import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';
import { GAME, KICK, PROBE, REPLAY, RULES, SEED, SIZE, gameOf, layoutProbe, type Game, type Obj, type Offsets, type Vec3 } from './game.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #6003.a92ab8c5', 2: 'AC2 #6003.1b35fecc', 3: 'AC3 #6003.de437e8a', 4: 'AC4 #6003.45f88142',
  5: 'AC5 #6003.59bcda5c', 6: 'AC6 #6003.23a13768', 7: 'AC7 #6003.e4468911', 8: 'AC8 #6003.2a7681af',
} as const;
export const PLANT = {
  steps_level: 'replay-steps-level', keys_reach_level: 'replay-keys-reach-level', ignores_skip: 'replay-ignores-skip',
  draws_held_state: 'replay-draws-held-state', framed_at_held_step: 'replay-framed-at-held-step',
} as const;

export const redact = (s: string): string => s.replaceAll(homedir(), '~');
export const show = (v: unknown, n = 1200): string => redact((JSON.stringify(v) ?? 'undefined').slice(0, n));
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
export const none = (failures: readonly string[], what: string): void => expect(failures.slice(0, 12), `${what}: ${failures.length} failures`).toEqual([]);
const word = (text: string): RegExp => new RegExp(`(^|[^0-9A-Za-z_])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^0-9A-Za-z_])`, 'i');
export function failsNaming(failures: readonly string[], named: readonly (readonly string[])[], what: string): void {
  expect(failures.length, `${what} fails`).toBeGreaterThan(0);
  const hit = failures.some((f) => named.every((any) => any.some((n) => word(n).test(f))));
  expect(hit, `${what}: a failure names ${named.map((any) => any.join(' or ')).join(' and ')}; the failures:\n  ${failures.slice(0, 8).map(redact).join('\n  ')}`).toBe(true);
}

const folders: string[] = [];
const children: ChildProcess[] = [];
export const closers: (() => Promise<unknown>)[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-6003-${tag}-`)));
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
export const once = <T>(make: () => T): (() => T) => { let made: { value: T } | undefined; return () => (made ??= { value: make() }).value; };

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
function built(name: string, args: string[]): string {
  const env = { ...process.env, PATH: `${TOOLCHAIN}:${process.env['PATH'] ?? ''}`, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(run.status, `cargo ${args.join(' ')} builds ${name}: ${redact(run.error?.message ?? (run.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 12).join('\n'))}`).toBe(0);
  const bin = join(tempDir('bin'), name);
  copyFileSync(join(TARGET, 'debug', name), bin);
  return bin;
}
const showBin = once(() => built('deep-show', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full']));
const driveBin = once(() => built('deep-drive', ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants']));

export const SESSION = { id: 'sess-6003', thread: 'thread-6003', name: 'Test agent: the replays', process: { pid: 4100, start: 1_000 } };
const PROCESSES = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
export function runShow(o: { docs: Obj; files?: Map<string, Buffer>; claims?: Obj; calls: Obj[] }, what: string): Obj[] {
  const evidence = tempDir('evidence');
  for (const [sha, bytes] of o.files ?? []) {
    mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  }
  const scenario = {
    evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, ...SIZE] } }, docs: o.docs, ...(o.claims ? { claims: o.claims } : {}), calls: o.calls,
  };
  const run = spawnSync(showBin(), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const answer = JSON.parse((run.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as Obj | null;
  expect(answer?.['ok'], `${what}: deep-show run takes the scenario: ${show(answer)} ${redact((run.stderr ?? '').slice(-600))}`).toBe(true);
  return answer!['replies'] as Obj[];
}

const offsets = once((): Offsets => {
  const { document, files } = layoutProbe();
  const [, queried] = runShow({
    docs: { [PROBE]: { panel: 'main' } }, files, calls: [
      { call: 'deep_show', session: SESSION.id, doc: PROBE, document, include: ['issues'] },
      { call: 'deep_query', session: SESSION.id, doc: PROBE, what: 'logic', items: [RULES], steps: [] },
    ],
  }, 'the layout probe');
  return (region, name) => {
    const entries = (queried?.['logic']?.[RULES]?.['region_map']?.['entries'] ?? []) as Obj[];
    const entry = entries.find((e) => e['region'] === region && e['name'] === name);
    expect(entry, `the rules' region map has ${region} ${name}: ${show(queried)}`).toBeDefined();
    return Number(entry!['offset']);
  };
});
export const gameWith = (...replays: Obj[]): Game => gameOf(offsets(), replays);
export const game = once(() => gameWith(REPLAY));

export function exported(): string {
  const { document, files } = game();
  const folder = join(tempDir('served'), 'game');
  const [presented, reply] = runShow({
    docs: { [GAME.doc]: { panel: 'main' } }, files, calls: [
      { call: 'deep show', peer: { pid: 3002, start: 3_000 }, doc: GAME.doc, document, include: ['issues'] },
      { call: 'export', doc: GAME.doc, out: folder, video: { codec: 'web' }, track: [] },
    ],
  }, 'the fixture game\'s web export');
  expect([presented!['outcome'], reply!['outcome']], `the fixture game is presented and exports to the web player: ${show(presented, 2000)} ${show(reply, 2000)}`).toEqual(['presented', 'exported']);
  return folder;
}

export const BALL_PATH = 'items/ball/at/pos';
export const KEEPER_PATH = 'items/keeper/at/pos';
export type Device = 'keys' | 'pad' | 'touch';
export const DEVICES: Device[] = ['keys', 'pad', 'touch'];
export interface Pose { position: Vec3; target: Vec3; fov: number; roll?: number }
export interface Replayed { t: number; camera: string; pose: Pose; values: Record<string, Vec3> }
export interface Row {
  step: number; screen: string | null; level: number; level_step: number; focus: string | null; layers: string[]; values: Record<string, number[]> | null; level_hash: string | null; hash: string;
  replay: number; replayed: Replayed | null;
}
export interface Answer { rows: Row[]; levelTracks: Obj[]; track: Obj[]; sought: Row[]; refused: Obj | null }
export interface Journey { to: number; actions?: Record<string, number[]>; during?: Record<string, number[]>; device?: Device; without?: boolean; seek?: number[] }
const SPAN = 6000;
const levelInput = (j: Journey): Obj => ({ level: { actions: j.actions ?? { kick: [KICK] }, span: SPAN }, replay: { level: 0, to: j.to, ...(j.during ? { during: j.during } : {}) } });

export class Replica {
  private buffer = '';
  private ended: Obj | undefined;
  private readonly waiting: ((line: Obj) => void)[] = [];
  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) { this.waiting.shift()?.(JSON.parse(this.buffer.slice(0, i)) as Obj); this.buffer = this.buffer.slice(i + 1); }
    });
    const end = (why: Obj): void => { this.ended ??= why; for (const wake of this.waiting.splice(0)) wake(this.ended); };
    child.on('exit', (code, signal) => end({ exited: signal ?? code }));
    child.on('error', (e) => end({ exited: e.message }));
  }
  static async start(plant?: string): Promise<Replica> {
    const dir = tempDir('replica');
    mkdirSync(join(dir, 'home'));
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: join(dir, 'home') };
    delete env['DEEP_DRIVE_PLANT'];
    if (plant) env['DEEP_DRIVE_PLANT'] = plant;
    const child = spawn(driveBin(), ['--out', dir], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'ignore'] });
    children.push(child);
    const replica = new Replica(child);
    const ready = await replica.next();
    expect(ready['ready'], `the replica starts${plant ? ` with the planted shell ${plant}` : ''}: ${show(ready)}`).toBe(true);
    return replica;
  }
  private next(): Promise<Obj> { return new Promise((done) => { if (this.ended) done(this.ended); else this.waiting.push(done); }); }
  call(line: Obj): Promise<Obj> { const reply = this.next(); this.child.stdin!.write(`${JSON.stringify(line)}\n`); return reply; }

  async shell({ document, files }: Game, shell: Obj, what: string): Promise<Answer> {
    const assets = Object.fromEntries([...files].map(([sha, bytes]) => [sha, bytes.toString('base64')]));
    const reply = await this.call({ call: 'play', document, assets, seed: SEED, shell: { size: SIZE, ...shell } });
    const answer = reply['shell'] as Obj | undefined;
    expect([Array.isArray(answer?.['steps']), answer?.['stopped'] ?? null], `${what}: the replica answers a row a shell step and doesn't stop short: ${show(reply)}`).toEqual([true, null]);
    return { rows: answer!['steps'] as Row[], levelTracks: (answer!['level_tracks'] ?? []) as Obj[], track: (answer!['track'] ?? []) as Obj[], sought: (answer!['sought'] ?? []) as Row[], refused: (answer!['refused'] ?? null) as Obj | null };
  }
  replay(on: Game, j: Journey, what: string): Promise<Answer> {
    return this.shell(on, { journey: 'replay', device: j.device ?? 'keys', ...levelInput(j), paths: [BALL_PATH, KEEPER_PATH], ...(j.without ? { replays: false } : {}), ...(j.seek ? { seek: j.seek } : {}) }, what);
  }
}
export const replica = once(() => Replica.start());

const PLAYTEST = join(REPO, 'packages', 'checks', 'playtest');
const JOURNEYS_KIND = 'shell.journeys';
export interface Checked { result: CheckResult; failures: string[] }
export type Check = (j: Journey, devices?: readonly Device[]) => Promise<Checked>;
export async function checkOn(played: Replica): Promise<Check> {
  const { document, files } = game();
  const assets = Object.fromEntries([...files].map(([sha, bytes]) => [sha, bytes.toString('base64')]));
  const hub = ({ call: _call, piece: _piece, ...run }: Obj): Promise<Obj> => played.call({ call: 'play', document, assets, ...run });
  const extensions = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const dir = tempDir('hub');
  const home = join(dir, 'deepbuild');
  mkdirSync(home);
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await extensions.openTrust({ record, now: Date.now });
  const { version } = JSON.parse(readFileSync(join(PLAYTEST, 'deepbuild.json'), 'utf8')) as { version: string };
  const release = [{ id: 'deepbuild/playtest', version, digest: extensions.packageDigest(PLAYTEST) }];
  const host = await extensions.openExtensionHost({ record, asks, supervisor, trust, home, release, now: Date.now, replica: hub } as unknown as Parameters<typeof extensions.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close'](); await supervisor.close(); await record.close(); });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST, builtBy: null, grant: { docs: [GAME.doc] } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `the playtest plug-in passes conformance: ${show(conformance)}`).toBe(true);
  const loaded = await host['load'](installed);
  expect(loaded.status, `the playtest plug-in loads: ${show(loaded)}`).toBe('loaded');
  return async (j, devices = ['keys']) => {
    const play = { piece: `${GAME.doc}@1`, seed: SEED, journeys: ['replay'], devices: [...devices], sizes: [SIZE], ...levelInput(j) };
    const spec = { kind: JOURNEYS_KIND, runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play };
    const result = await host['runCheck'](JOURNEYS_KIND, spec, { checkout: tempDir('checkout'), deadline: TIMEOUT }) as CheckResult;
    return { result, failures: result.failures.map((f) => f.message) };
  };
}
export const passed = ({ result, failures }: Checked, what: string): void => expect([result.outcome, failures], `${what} passes ${JOURNEYS_KIND}`).toEqual(['passed', []]);

export function requireFile(path: string, what: string): void {
  if (!existsSync(path)) expect.fail(`BLOCKED: ${what} isn't at ${redact(path)}; this is not a pass`);
}
