import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const LANE = join(REPO, 'scripts', 'pacing.mjs');
export const BUDGETS = join(REPO, 'benchmarks', 'pacing.json');
export const DEMOS = join(REPO, 'benchmarks', 'demos.json');
export const DESIGN = join(REPO, 'docs', 'technical-design.md');
export const FORMAT = 'pacing.report@1';
export const SHIPPED = ['scroll-list', 'open-session', 'follow-live-turn', 'follow-live-turn-busy', 'needs-you', 'session', 'project'];
export const MOTION_SHIPPED = ['needs-you', 'session', 'project'];
export const DEFAULT_RUNS = 5;
export const TARGET = process.env.CARGO_TARGET_DIR ? resolve(process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const LANE_MS = 50 * 60_000;
const BUILD_MS = 50 * 60_000;

export type Claim = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED' | 'INVALID';
export interface Budget { late_per_s: number; longest_ms: number; runs?: number }
export interface Run { late: number; motion_s: number; late_per_s: number; longest_ms: number; frames: number; idle_cores: number }
export interface LateFrame { step: string; frame: number; at_ms: number; ms: number; during?: string[] }
export interface Work { name: string; priority: string; started_ms: number; ended_ms: number }
export interface Journey {
  name: string; claim: Claim; why: string; budget: Budget | null; runs: Run[]; late_per_s: number; longest_ms: number;
  late: LateFrame[]; pipelines: { pipeline: string; frame: number; step: string }[]; work: Work[];
}
export interface Piece { name: string; claim: Claim; why?: string; rung: string; reason: string; late_per_s: number; longest_ms: number; first_settled_ms: number; peak_gpu_bytes: number }
export interface Machine { model: string; chip: string; memory_bytes: number; build: string; power: string; low_power: boolean; thermal: string; reference: boolean; floor: boolean }
export interface Trace { tool: string; frames_lane: number; frames_os: number; intervals_lane: number[]; intervals_os: number[]; max_diff_ms: number; refresh_ms: number }
export interface Bar { journeys: { name: string; claim: Claim; why: string }[]; demos: { issue: number; name: string; claim: Claim; why: string }[] }
export interface Report {
  format: string; mode: string; claim: Claim; why: string; machine: Machine;
  load: { idle_cores: number; cores: number; idle_floor: number; load_1m: number };
  refresh_ms: number; journeys: Journey[]; pieces?: Piece[]; trace?: Trace; bar?: Bar; asks: { kind: string; what: string }[];
}
export interface Ran { code: number | null; stdout: string; stderr: string; timedOut: boolean }
export interface Lane extends Ran { report: Report }

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}`); };
const tail = (text: string, n = 1500): string => text.slice(-n);

const temps: string[] = [];
const running = new Set<ChildProcess>();
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pace1609-')));
  temps.push(dir);
  return dir;
}
function stopGroupOf(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch { return; }
}
export function cleanUp(): void {
  for (const child of running) stopGroupOf(child);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function envWithoutGitOrPlants(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^GIT_/.test(key) && !/PLANT/.test(key)) env[key] = value;
  env.CARGO_HOME ??= join(userInfo().homedir, '.cargo');
  env.RUSTUP_HOME ??= join(userInfo().homedir, '.rustup');
  env.NO_COLOR = '1';
  return { ...env, ...extra };
}

function runInOwnGroup(command: string, args: string[], env: NodeJS.ProcessEnv, ms: number): Promise<Ran> {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd: REPO, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    running.add(child);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-40_000); });
    const timer = setTimeout(() => { timedOut = true; stopGroupOf(child); }, ms);
    child.on('error', (e) => { stderr += String(e); });
    child.on('close', (code) => { clearTimeout(timer); running.delete(child); done({ code, stdout, stderr, timedOut }); });
  });
}

export function requireLane(): void {
  if (!existsSync(LANE)) throw Error('scripts/pacing.mjs is missing: there is no pacing lane to run');
}

let built: Promise<string> | undefined;
export function buildLaneApp(): Promise<string> {
  built ??= (async () => {
    const lease = join(REPO, 'scripts', 'lease');
    const env = envWithoutGitOrPlants({ CARGO_TARGET_DIR: TARGET });
    const cargo = await runInOwnGroup(lease, ['cargo', 'build', '--locked', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'env-plants,frame-log'], env, BUILD_MS);
    if (cargo.code !== 0) throw Error(`the lane's app didn't build (cargo build -p deep-app --features env-plants,frame-log): ${tail(cargo.stderr)}`);
    const npm = await runInOwnGroup(lease, ['npm', 'run', 'build', '--workspaces'], env, BUILD_MS);
    if (npm.code !== 0) throw Error(`the JS workspaces didn't build: ${tail(npm.stderr)}`);
    return join(TARGET, 'debug', 'deep-app');
  })();
  return built;
}

export async function pacing(mode: string, flags: string[] = []): Promise<Lane> {
  requireLane();
  const args = [LANE, mode, ...flags];
  if (mode !== 'bar') args.push('--app', await buildLaneApp());
  const home = join(tempDir(), 'home');
  mkdirSync(home);
  const ran = await runInOwnGroup(process.execPath, args, envWithoutGitOrPlants({ HOME: home }), LANE_MS);
  if (ran.timedOut) inconclusive(`node scripts/pacing.mjs ${mode} ${flags.join(' ')} ran past ${LANE_MS / 60_000} min and was stopped: ${tail(ran.stderr)}`);
  const last = ran.stdout.trim().split('\n').at(-1) ?? '';
  let report: Report;
  try {
    report = JSON.parse(last) as Report;
  } catch {
    throw Error(`the lane's last line of stdout is not its JSON report (exit ${ran.code}): ${tail(ran.stdout, 800)} ${tail(ran.stderr)}`);
  }
  expect(report.format, 'the report names its format').toBe(FORMAT);
  expect(report.mode, 'the report names its mode').toBe(mode);
  if (report.claim === 'INCONCLUSIVE' && /no grant/i.test(report.why)) inconclusive(`the lane had no timed grant: ${report.why}`);
  if (mode !== 'floor' && report.claim === 'BLOCKED') blocked(`the lane is BLOCKED: ${report.why}`);
  expect(ran.code, `the exit code for a ${report.claim} claim (${report.why}): ${tail(ran.stderr, 600)}`).toBe(report.claim === 'FAIL' || report.claim === 'INVALID' ? 1 : 0);
  return { ...ran, report };
}

export function journeyOf(report: Report, name: string): Journey {
  const found = (report.journeys ?? []).filter((j) => j.name === name);
  expect(found.length, `one ${name} among ${JSON.stringify((report.journeys ?? []).map((j) => j.name))}`).toBe(1);
  const journey = found[0]!;
  if (journey.claim === 'BLOCKED') blocked(`${name}: ${journey.why}`);
  if (journey.claim === 'INCONCLUSIVE' && /no grant/i.test(journey.why)) inconclusive(`${name}: ${journey.why}`);
  return journey;
}

export function inconclusiveIfLoaded(journey: Journey): void {
  if (journey.claim === 'INCONCLUSIVE') inconclusive(`${journey.name}: ${journey.why}`);
}

export function onFloorMac(report: Report): void {
  if (!report.machine.floor) blocked(`no floor Mac is leased (this is a ${report.machine.model}): ${report.asks.map((a) => a.what).join('; ') || report.why}`);
}

export interface Budgets { reference: Record<string, Budget>; floor: Record<string, Budget> }
export const budgetsFile = (): Budgets => JSON.parse(readFileSync(BUDGETS, 'utf8')) as Budgets;
export const ceilingsOf = (b: Budget): Budget => ({ late_per_s: b.late_per_s, longest_ms: b.longest_ms });
export const withinCeilings = (r: { late_per_s: number; longest_ms: number }, b: Budget): boolean => r.late_per_s <= b.late_per_s && r.longest_ms <= b.longest_ms;
export const justAbove = (ceiling: number, measured: number, slack: number): boolean => ceiling >= measured && ceiling <= measured * 1.25 + slack;

export const numbersIn = (text: string): number[] => [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
export const namesNumber = (text: string, value: number, within = 0): boolean => numbersIn(text).some((n) => Math.abs(n - value) <= within);

export const sysctl = (key: string): string => execFileSync('sysctl', ['-n', key], { encoding: 'utf8' }).trim();

export function thisMac(): Machine {
  return {
    model: sysctl('hw.model'), chip: sysctl('machdep.cpu.brand_string'), memory_bytes: Number(sysctl('hw.memsize')),
    build: execFileSync('sw_vers', ['-buildVersion'], { encoding: 'utf8' }).trim(), power: 'ac', low_power: false, thermal: 'nominal',
    reference: true, floor: true,
  };
}

const MODEL = /\b(?:Mac|MacBookAir|MacBookPro|iMac|Macmini)\d+,\d+\b/;
export function floorMacOfDesign(): Machine {
  const text = readFileSync(DESIGN, 'utf8');
  const at = text.indexOf('## Numbers version 0 has to hold');
  const end = text.indexOf('\n## ', at + 3);
  const section = at < 0 ? '' : text.slice(at, end < 0 ? undefined : end);
  const sentence = section.split(/(?<=[.;])\s+/).find((s) => /floor Mac/i.test(s) && MODEL.test(s.slice(s.search(/floor Mac/i))));
  if (!sentence) throw Error('docs/technical-design.md, "Numbers version 0 has to hold", names no floor Mac with its model identifier');
  const after = sentence.slice(sentence.search(/floor Mac/i));
  const model = MODEL.exec(after)![0];
  const chip = /\bM\d\b/.exec(after)?.[0];
  const gb = /(\d+) GB/.exec(after)?.[1];
  if (!chip || !gb) throw Error(`the design's floor Mac sentence gives no chip or memory: ${sentence}`);
  return { model, chip: `Apple ${chip}`, memory_bytes: Number(gb) * 2 ** 30, build: '25A354', power: 'ac', low_power: false, thermal: 'nominal', reference: false, floor: true };
}

const passedRun = (): Run => ({ late: 0, motion_s: 2, late_per_s: 0, longest_ms: 12, frames: 120, idle_cores: 7 });
const passedJourney = (name: string): Journey => ({
  name, claim: 'PASS', why: `${name} within its floor budget`, budget: { late_per_s: 0.5, longest_ms: 25 },
  runs: Array.from({ length: DEFAULT_RUNS }, passedRun), late_per_s: 0, longest_ms: 12, late: [], pipelines: [], work: [],
});
const passedPiece = (name: string): Piece => ({ name, claim: 'PASS', rung: 'full', reason: 'held at the top rung', late_per_s: 0, longest_ms: 12, first_settled_ms: 400, peak_gpu_bytes: 64 * 2 ** 20 });

export function writeFloorReport(dir: string, file: string, machine: Machine, journeys: string[]): string {
  const report: Report = {
    format: FORMAT, mode: 'floor', claim: 'PASS', why: 'every journey and piece within its floor budget', machine,
    load: { idle_cores: 7.5, cores: 8, idle_floor: 1, load_1m: 0.4 }, refresh_ms: 16.667,
    journeys: journeys.map(passedJourney), pieces: ['core view', 'figure', 'showpiece'].map(passedPiece), asks: [],
  };
  const path = join(dir, file);
  writeFileSync(path, `${JSON.stringify(report)}\n`);
  return path;
}

export function writeJson(dir: string, file: string, value: unknown): string {
  const path = join(dir, file);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
}
