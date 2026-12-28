import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { Pool, REPO, blocked, canon, driveBin, keepAsset, putPiece, sha256, show, tempDir, type CheckResult, type Obj } from '../184/helpers.ts';
import { EVERY_PATH, EXIT_GOAL, MAZE_PLAY, RUNS, SEED, SPAN, mazePiece } from './maze.ts';

export { canon, inconclusive, macOnly, runSeed, show, word, type CheckResult, type Obj } from '../184/helpers.ts';

export const AC = { 1: '#4285.cd2d3867', 2: '#4285.e13e9d98', 3: '#4285.7416a5c3', 4: '#4285.40781264', 5: '#4285.f1a0a492', 6: '#4285.dfd7bb84' } as const;
export const TIMEOUT = 5_400_000;
export const STEP_60 = 705_600_000 / 60;
export const TRAIN_DIR = join(REPO, 'packages', 'jobs', 'train');
export const TRAIN_KIND = 'train';
export const PLANT_ENV = 'DEEP_4285_PLANT';
export const SCORE_KIND = 'ext.score-check.score';
export const MAZE_DOC = '01JB4285P00000000000000001';
const HERE = dirname(fileURLToPath(import.meta.url));
const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
const SCORE_FIXTURE = join(HERE, 'fixtures', 'score-check');
const DEADLINE = 3_600_000;

delete process.env[PLANT_ENV];
delete process.env['DEEP_DRIVE_PLANT'];

const closers: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

export interface Hub { host: Obj; calls: Obj[] }
type Package = 'train' | 'playtest' | 'score-check';
const refusing = async (): Promise<Obj> => ({ ok: false, error: { code: 'refused', message: 'this hub plays nothing' } });

export async function openHub(packages: Package[], replica: (c: Obj) => Promise<Obj> = refusing): Promise<Hub> {
  if (packages.includes('train')) expect(existsSync(join(TRAIN_DIR, 'deepbuild.json')), 'the train job is a first-party job package at packages/jobs/train').toBe(true);
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const dir = tempDir('hub4285');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const release: { id: string; version: string; digest: string }[] = [];
  const folders: Record<Package, string> = { train: TRAIN_DIR, playtest: PLAYTEST_DIR, 'score-check': '' };
  if (packages.includes('playtest')) {
    const m = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
    release.push({ id: String(m['id']), version: String(m['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) });
  }
  if (packages.includes('score-check')) {
    const pkg = join(tempDir('score-check'), 'score-check');
    cpSync(SCORE_FIXTURE, pkg, { recursive: true });
    for (const e of readdirSync(pkg)) if (e.endsWith('.fixture')) renameSync(join(pkg, e), join(pkg, e.slice(0, -'.fixture'.length)));
    const file = join(pkg, 'deepbuild.json');
    const m = JSON.parse(readFileSync(file, 'utf8')) as Obj;
    m['digest'] = hostEntry.packageDigest(pkg);
    writeFileSync(file, `${JSON.stringify(m, null, 2)}\n`);
    release.push({ id: String(m['id']), version: String(m['version']), digest: hostEntry.packageDigest(pkg) });
    folders['score-check'] = pkg;
  }
  const calls: Obj[] = [];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor, trust, home, release, now: Date.now,
    replica: async (c: Obj) => { calls.push(c); return replica(c); },
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await supervisor.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  for (const p of packages) {
    const installed = await host['install']({ from: folders[p], builtBy: null, grant: p === 'train' ? {} : { docs: [MAZE_DOC] } });
    const conformance = await host['check'](installed);
    expect(conformance.passed, `${p} passes its conformance on this suite's hub: ${show(conformance)}`).toBe(true);
    const load = await host['load'](installed);
    expect(load.status, `${p} loads on this suite's hub: ${show(load)}`).toBe('loaded');
  }
  return { host, calls };
}

export interface TrainAsk { play: Obj; reward: string; steps: number; seed: number; plant?: string }
export interface Trained { sha: string; bytes: Buffer; report: Obj; ms: number; counters: Obj[] }

async function runTrain(hub: Hub, ask: TrainAsk, counters: Obj[]): Promise<Record<string, Uint8Array>> {
  const listed = (hub.host['jobs']() as Obj[]).find((k) => k['kind'] === TRAIN_KIND);
  const tool = listed?.['tools']?.[0]?.['tool'] as string | undefined;
  expect(tool, `the hub lists a tool of the job kind ${TRAIN_KIND}: ${show((hub.host['jobs']() as Obj[]).map((k) => k['kind']))}`).toBeTypeOf('string');
  const params = hub.host['jobParams'](TRAIN_KIND, { play: ask.play, reward: ask.reward, steps: ask.steps, seed: ask.seed });
  const piece = Buffer.from(JSON.stringify(mazePiece()));
  if (ask.plant) process.env[PLANT_ENV] = ask.plant;
  try {
    return await hub.host['runJobTool'](tool, TRAIN_KIND, params, { piece }, undefined, undefined, (c: Obj) => counters.push(c));
  } finally {
    delete process.env[PLANT_ENV];
  }
}

export async function train(hub: Hub, ask: TrainAsk): Promise<Trained> {
  const counters: Obj[] = [];
  const at = performance.now();
  const outputs = await runTrain(hub, ask, counters);
  const ms = performance.now() - at;
  expect(outputs['policy'] && outputs['report'], `the train job writes the outputs policy and report: ${show(Object.keys(outputs))}`).toBeTruthy();
  const bytes = Buffer.from(outputs['policy']!);
  const report = JSON.parse(Buffer.from(outputs['report']!).toString('utf8')) as Obj;
  const sha = sha256(bytes);
  keepAsset({ sha, b64: bytes.toString('base64') });
  return { sha, bytes, report, ms, counters };
}

export async function trainRefusal(hub: Hub, ask: TrainAsk): Promise<{ name: string; message: string; counters: Obj[] }> {
  const counters: Obj[] = [];
  try {
    await runTrain(hub, ask, counters);
  } catch (e) {
    return { name: String((e as Error).name), message: String((e as Error).message), counters };
  }
  return { name: '', message: '', counters };
}

export const stepped = (counters: Obj[]): number => Math.max(0, ...counters.map((c) => Number(c['done'] ?? 0)));

export async function openPool(plant?: string): Promise<Pool> {
  const bin = driveBin('debug');
  return Pool.open([{ bin, ...(plant ? { plant } : {}) }, { bin, ...(plant ? { plant } : {}) }]);
}

export const mazeDocument = (): string => putPiece(MAZE_DOC, mazePiece());

export const playtestInput = (bots: Obj[], o: Obj = {}): Obj => ({
  piece: mazeDocument(), play: MAZE_PLAY, bots, runs: RUNS, seed: SEED, span: SPAN, goals: [EXIT_GOAL], piece_seed: 'own', frames: { every: 0 }, ...o,
});
export const playtestSpec = (kind: string, input: Obj, more: Obj = {}): Obj => ({ kind, runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input, ...more });
export async function runCheck(hub: Hub, kind: string, input: Obj, more: Obj = {}): Promise<CheckResult & { runs?: Obj[] }> {
  return (await hub.host['runCheck'](kind, playtestSpec(kind, input, more), { checkout: tempDir('checkout4285'), deadline: DEADLINE })) as CheckResult & { runs?: Obj[] };
}
export const shown = (r: CheckResult): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 3000) || '(none)'}`;
export const steppedPlays = (pool: Pool): Obj[] => pool.log.filter((p) => p.reply['ok'] === true && Number(p.reply['steps']) > 0);

export function rowsTaken(entries: Obj[], steps: number): (number[] | null)[] {
  const taken: (number[] | null)[] = new Array<number[] | null>(steps - 1).fill(null);
  for (const e of entries) {
    const v = e['value'] as Obj | undefined;
    if (e['control'] !== 'aim' || v?.['phase'] !== 'press' || !Array.isArray(v['cell'])) continue;
    const k = Number(e['t']) / STEP_60;
    if (Number.isInteger(k) && k >= 1 && k <= steps - 1) taken[k - 1] = [0, Number(v['cell'][0]), Number(v['cell'][1])];
  }
  return taken;
}

export const recordedPlay = (pool: Pool, sha: string, seed: number, steps: number): Promise<Obj> =>
  pool.play({ piece: mazePiece(), seed, piece_seed: 'own', span: { steps }, bot: { logic: { policy: sha } }, play: MAZE_PLAY, values: EVERY_PATH, frames: [] });

export type Arch = 'arm64' | 'x86_64' | 'wasm32';
export const ARCHES: Arch[] = ['arm64', 'x86_64', 'wasm32'];
export const PLATFORM_MATH = 'plant-platform-math';
const TRIPLE: Record<Arch, string | null> = { arm64: null, x86_64: 'x86_64-apple-darwin', wasm32: 'wasm32-unknown-unknown' };
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0',
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};

export function cannotRun(arch: Arch): string | null {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return `this is ${process.platform} ${process.arch}, not an arm64 Mac`;
  const triple = TRIPLE[arch];
  if (!triple) return null;
  const listed = spawnSync('rustup', ['target', 'list', '--installed'], { env: CARGO_ENV, encoding: 'utf8' });
  if (listed.error || !listed.stdout.split('\n').includes(triple)) return `rustup lists no installed target ${triple}`;
  if (arch === 'x86_64' && spawnSync('arch', ['-x86_64', '/usr/bin/true']).status !== 0) return 'Rosetta 2 can\'t run an x86_64 binary here';
  return null;
}

const builds = new Map<string, string>();
export function policyBuild(arch: Arch, planted: boolean): string {
  const key = `${arch}${planted ? '-planted' : ''}`;
  const known = builds.get(key);
  if (known) return known;
  const triple = TRIPLE[arch];
  const features = planted ? ['--features', PLATFORM_MATH] : [];
  const args = arch === 'wasm32'
    ? ['rustc', '--locked', '-p', 'deep-policy', '--lib', '--crate-type', 'cdylib', '--target', triple!, ...features]
    : ['build', '--locked', '-p', 'deep-policy', '--bin', 'deep-policy', ...(triple ? ['--target', triple] : []), ...features];
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...args], { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error) blocked(`cargo could not run: ${run.error.message}`);
  expect(run.status, `cargo ${args.join(' ')} builds the policy's step: ${(run.stderr ?? '').split('\n').filter((l) => /error/.test(l)).slice(0, 12).join('\n')}`).toBe(0);
  const built = arch === 'wasm32' ? join(TARGET, triple!, 'debug', 'deep_policy.wasm') : join(TARGET, ...(triple ? [triple] : []), 'debug', 'deep-policy');
  const copy = join(tempDir('policy-build'), `deep-policy-${key}${arch === 'wasm32' ? '.wasm' : ''}`);
  copyFileSync(built, copy);
  builds.set(key, copy);
  return copy;
}

export function act(arch: Arch, file: string, call: Obj): Obj {
  if (arch === 'wasm32') {
    const e = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(file)), {}).exports as Obj;
    const bytes = Buffer.from(JSON.stringify(call));
    const at = Number(e['deep_policy_alloc'](bytes.length));
    new Uint8Array(e['memory'].buffer, at, bytes.length).set(bytes);
    const room = BigInt(e['deep_policy_call'](at, bytes.length));
    const ptr = Number(room >> 32n);
    const len = Number(room & 0xffffffffn);
    const text = Buffer.from(new Uint8Array(e['memory'].buffer, ptr, len)).toString('utf8');
    e['deep_policy_free'](ptr, len);
    return JSON.parse(text) as Obj;
  }
  const run = spawnSync(arch === 'x86_64' ? 'arch' : file, arch === 'x86_64' ? ['-x86_64', file] : [], { input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  expect(run.status, `deep-policy on ${arch} answers: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  return JSON.parse(run.stdout.split('\n')[0] ?? '') as Obj;
}

export interface Difference { step: number; rows: Record<string, unknown> }
export function firstDifference(rows: Record<string, unknown[]>): Difference | null {
  const lists = Object.entries(rows);
  const longest = Math.max(0, ...lists.map(([, r]) => r.length));
  for (let k = 0; k < longest; k++) {
    const at = lists.map(([a, r]) => [a, r[k]] as const);
    if (new Set(at.map(([, r]) => canon(r ?? 'none'))).size > 1) return { step: k, rows: Object.fromEntries(at) };
  }
  return null;
}
export const differenceText = (d: Difference): string =>
  `the policy's rows first differ at step ${d.step}: ${Object.entries(d.rows).map(([a, r]) => `${a} ${canon(r ?? 'none')}`).join(', ')}`;
