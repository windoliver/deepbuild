import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, expect } from 'vitest';
import { ENV_BEFORE_OTHER_SUITES_HELPERS_CLEAR_IT as CALLER_ENV } from './caller-env.ts';
import { ALPHA, DOC, PANELS, PROCESSES, REPO, SESSIONS, openCanvasCore, tempDir, type CanvasCore } from '../411/helpers.ts';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';
import type { Spoken } from './fixtures.ts';

export { DOC, KEY } from '../411/helpers.ts';
export { judge } from '../184/helpers.ts';

export type Obj = { [key: string]: any };

export const AC = { 1: 'AC1 #511.8394c420', 2: 'AC2 #511.9b04f2d3', 3: 'AC3 #511.39b5a0bb' } as const;
export const TIMEOUT = 3_600_000;
const RUN_DEADLINE = 600_000;

export const LIPSYNC_ID = 'deepbuild/lipsync';
export const FACE_TRACK_ID = 'deepbuild/face-track';
export const KIND = 'lipsync.video';
const LIPSYNC_DIR = join(REPO, 'packages', 'checks', 'lipsync');
const FACE_TRACK_DIR = join(REPO, 'packages', 'jobs', 'face-track');
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function lipsyncManifest(): Obj {
  const path = join(LIPSYNC_DIR, 'deepbuild.json');
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Obj) : {};
}
export function faceTrackManifest(): Obj {
  const path = join(FACE_TRACK_DIR, 'deepbuild.json');
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Obj) : {};
}
async function exportsOf(file: string): Promise<Obj> {
  const path = join(LIPSYNC_DIR, file);
  return existsSync(path) ? ((await import(path)) as Obj) : {};
}
export const lipsyncEntry = (): Promise<Obj> => exportsOf('index.ts');
export async function lipsyncKit(): Promise<Obj | undefined> {
  const made = (await exportsOf('kit.ts'))['lipsyncKit'];
  return typeof made === 'function' ? (made() as Obj) : undefined;
}
export const plantedFill = (kit: Obj, name: string): Obj | undefined => (kit['planted'] as Obj[]).find((p) => p['name'] === name);
export const referenceFill = (kit: Obj): Obj => (kit['clean']() as Obj[])[0]!;
export const fixtureSpec = (kit: Obj, fixture: string): Obj | undefined =>
  (kit['fixtures'] as Obj[]).map((f) => f['input']?.['spec'] as Obj | undefined).find((spec) => spec?.['lipsync']?.['doc'] === `${fixture}@1`);

export interface Found { code: string; [field: string]: unknown }
export type Result = CheckResult & { lipsync?: Obj & { found?: Found[] } };
export const told = (r: Result): string =>
  `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 2000) || '(none)'}; lipsync: ${show({ ...r.lipsync, found: (r.lipsync?.found ?? []).slice(0, 6) })}`;
export const foundOf = (r: Result, code: string): Found[] => (r.lipsync?.found ?? []).filter((f) => f.code === code);
export async function runFill(fill: Obj, spec: Obj): Promise<Result> {
  return (await fill['run'](spec, { checkout: tempDir('fill'), deadline: RUN_DEADLINE, now: Date.now })) as Result;
}

let showBuilt: Promise<string> | undefined;
function buildShow(): Promise<string> {
  showBuilt ??= new Promise((done) => {
    const env = {
      ...CALLER_ENV, PATH: `/opt/homebrew/opt/rustup/bin:${CALLER_ENV['PATH'] ?? '/usr/bin:/bin'}`, CARGO_INCREMENTAL: CALLER_ENV['CARGO_INCREMENTAL'] ?? '0',
      CARGO_PROFILE_DEV_DEBUG: CALLER_ENV['CARGO_PROFILE_DEV_DEBUG'] ?? '0', DEEP_LEASE_WAIT: CALLER_ENV['DEEP_LEASE_WAIT'] ?? '720',
    };
    const child = spawn(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '--bin', 'deep-show'], { cwd: REPO, env, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-20_000); });
    child.on('error', (e) => done(`scripts/lease could not start: ${e.message}`));
    child.on('close', (code) => done(code === 0 ? '' : `scripts/lease cargo build --locked --bin deep-show exits ${String(code)}: ${stderr.split('\n').filter((l) => !/Compiling|Blocking|Finished|Downloaded|Downloading|Updating/.test(l)).join('\n').slice(-2500)}`));
  });
  return showBuilt;
}
const showBinary = (): string => join(CALLER_ENV['CARGO_TARGET_DIR'] ? resolve(REPO, CALLER_ENV['CARGO_TARGET_DIR']) : join(REPO, 'target'), 'debug', 'deep-show');

const closers: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close().catch(() => undefined); }, 120_000);

async function loadLipsync(core: CanvasCore, docs: readonly string[]): Promise<Obj> {
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const dir = tempDir('world');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const release = [{ id: LIPSYNC_ID, version: String(lipsyncManifest()['version']), digest: hostEntry.packageDigest(LIPSYNC_DIR) }];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, release, now: Date.now, canvas: (call: Record<string, unknown>) => core.call(call),
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: LIPSYNC_DIR, builtBy: null, grant: { docs: [...docs] } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `${LIPSYNC_ID} passes conformance at install: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `${LIPSYNC_ID} loads in the hub: ${show(load)}`).toBe('hub');
  return host;
}

export interface World { evidence: string; core: CanvasCore; host: Obj }
let world: Promise<World> | undefined;
export function openWorld(): Promise<World> {
  world ??= (async () => {
    expect(await buildShow(), 'BLOCKED: deep-show builds, for the canvas core; this is not a pass').toBe('');
    const docs = Object.values(DOC);
    const evidence = tempDir('evidence');
    const core = await openCanvasCore(showBinary(), { evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS, packs: [], docs: Object.fromEntries(docs.map((d) => [d, { panel: 'main' }])) });
    return { evidence, core, host: await loadLipsync(core, docs) };
  })();
  return world;
}

export async function presentFilm(w: World, doc: string, document: Obj, firstWord: Spoken): Promise<string> {
  const shown = await w.core.call({ call: 'deep_show', session: ALPHA.id, doc, document, include: ['issues'] });
  expect(shown['outcome'], `BLOCKED: the canvas core presents the fixture film (${show(shown)}); this is not a pass`).toBe('presented');
  const onset = await w.core.call({ call: 'time', doc, text: `@${firstWord.word}` });
  expect(onset['t'], `BLOCKED: the film's script compiles and its first word starts where the fixture laid it (${show(onset)}); this is not a pass`).toBe(firstWord.start);
  return `${doc}@${String(shown['rev'])}`;
}

export interface Read { value: unknown; key: unknown }
export async function queryPaths(w: World, at: string, paths: readonly string[]): Promise<Record<string, Read>> {
  const cut = at.lastIndexOf('@');
  const reply = await w.core.call({ call: 'deep_query', session: ALPHA.id, doc: at.slice(0, cut), rev: Number(at.slice(cut + 1)), paths: [...paths], at: ['0s'] }) as Obj;
  return Object.fromEntries(paths.map((p) => [p, { value: reply['values']?.[p]?.[0] ?? null, key: reply['keys']?.[p]?.[0] ?? null }]));
}

export const specOf = (input: Obj): Obj => ({ kind: KIND, runner: LIPSYNC_ID, inputs: [], depth: 'journey', oracle: 'code', contract: null, lipsync: input });
export async function runLipsync(w: World, input: Obj): Promise<Result> {
  return (await w.host['runCheck'](KIND, specOf(input), { checkout: tempDir('checkout'), deadline: RUN_DEADLINE })) as Result;
}
