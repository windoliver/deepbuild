import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import type { Cover, JourneyRun, JourneyRunOptions, Locator, Plant, Requirement } from '../../../packages/checks-journey/src/index.ts';
import { openEvidenceStore, type EvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openRecord, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

export const SHOP = fileURLToPath(new URL('./fixtures/shop/', import.meta.url));
export const JOURNEYS = {
  checkout: '.deepbuild/journeys/checkout.yaml',
  stops: '.deepbuild/journeys/stops.yaml',
  many: '.deepbuild/journeys/many.yaml',
  menu: '.deepbuild/journeys/menu.yaml',
} as const;
export type JourneyName = keyof typeof JOURNEYS;
export const DAY = 86_400_000;

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key === 'AI_AGENT') delete process.env[key];
const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh3237-${tag}-`));
  made.push(dir);
  return dir;
}
process.env.HOME = tempDir('home');

const deadline = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms).unref(); }); // deadline: bounds the wait for stopped shops to exit, after which they are killed
const exited = (pid: number): { done: Promise<void>; stop: () => void } => {
  const watch = spawn('tail', ['-s', '0.05', `--pid=${pid}`, '-f', '/dev/null'], { stdio: 'ignore' });
  return { done: new Promise<void>((resolve) => { watch.on('exit', () => resolve()); watch.on('error', () => resolve()); }), stop: () => { watch.kill(); } };
};
const checkouts: string[] = [];
export function serverPids(dir: string): number[] {
  const pids = join(dir, '.pids');
  if (!existsSync(pids)) return [];
  return readdirSync(pids).map((name) => /^server\.(\d+)$/.exec(name)?.[1]).filter((p): p is string => !!p).map(Number);
}
const runsThisSuite = (pid: number): boolean => {
  try { return /\/tmp\/dh3237-/.test(execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })); } catch { return false; }
};
async function stopShops(): Promise<void> {
  const pids = checkouts.flatMap(serverPids).filter(runsThisSuite);
  for (const pid of pids) try { process.kill(pid, 'SIGTERM'); } catch { continue; }
  const watches = pids.map(exited);
  await Promise.race([Promise.all(watches.map((w) => w.done)), deadline(3000)]);
  for (const w of watches) w.stop();
  for (const pid of pids.filter(runsThisSuite)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
}

export interface World { record: RecordStore; sup: Supervisor; evidence: EvidenceStore }
const worlds: World[] = [];
export async function openWorld(): Promise<World> {
  const dir = tempDir('world');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence') });
  const w = { record, sup, evidence };
  worlds.push(w);
  return w;
}

afterAll(async () => {
  for (const w of worlds.splice(0)) { await w.sup.close().catch(() => undefined); await w.record.close().catch(() => undefined); }
  await stopShops();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

export type Flag = 'pay-div' | 'pay-ignores-enter' | 'menu-hover-only' | 'no-pay';
export function shop(flags: Flag[] = []): string {
  const dir = join(tempDir('checkout'), 'shop');
  cpSync(SHOP, dir, { recursive: true });
  writeFileSync(join(dir, 'build.json'), `${JSON.stringify({ flags })}\n`);
  const done = join(dir, '.deepbuild/done.yaml');
  writeFileSync(done, readFileSync(done, 'utf8').replace('up: "node server.mjs"', `up: "${process.execPath} server.mjs"`));
  checkouts.push(dir);
  return dir;
}

export type KeysPlant = 'pointer-when-unfocused' | 'drops-reached-count' | 'keys-gate-on-reading-alone' | 'unbounded-tab';
export type KeysState = 'reached' | 'not reached' | 'reached and nothing happened';
export type Failure = JourneyRun['failures'][number];
export interface KeysStep { id: string; state: KeysState; stops: number | null; locator: Locator | null; failure: Failure | null }
export interface KeysReading { journey: string; run: string; outcome: JourneyRun['outcome']; failures: Failure[]; steps: KeysStep[]; video: string | null; trace: string | null; record: string | null }
export type KeysRequirement = Omit<Requirement, 'names'> & { names?: NonNullable<Requirement['names']> & { keyboard?: boolean } };
type ReadKeys = (run: JourneyRun, o: JourneyRunOptions) => Promise<KeysReading | null>;
type CoverWithKeys = (run: JourneyRun, requirement: KeysRequirement, options?: { plant?: KeysPlant; keys?: KeysReading }) => Cover;

export type Surface = typeof import('../../../packages/checks-journey/src/index.ts');
export const surface = (): Promise<Surface> => import('../../../packages/checks-journey/src/index.ts');
export const coverOf = async (): Promise<CoverWithKeys> => (await surface()).requirementCover as unknown as CoverWithKeys;

let runs = 0;
export function options(w: World, dir: string, journey: JourneyName, plant?: KeysPlant): JourneyRunOptions {
  runs += 1;
  const run = `run:01KC${String(Date.now()).slice(-8)}${String(runs).padStart(14, '0')}`;
  return { host: w.sup, evidence: w.evidence, run, checkout: dir, journey: JOURNEYS[journey], trees: { checkout: dir, digests: {}, worktree: join(tempDir('worktree'), 'repo'), others: [] }, ...(plant ? { plant: plant as unknown as Plant } : {}) };
}

export async function passedJourney(w: World, journey: JourneyName, flags: Flag[]): Promise<{ run: JourneyRun; options: JourneyRunOptions }> {
  const { runJourney } = await surface();
  const o = options(w, shop(flags), journey);
  const run = await runJourney(o);
  expect(run.outcome, `the ${journey} journey passes by pointer with ${JSON.stringify(flags)}: ${JSON.stringify(run.failures)}`).toBe('passed');
  return { run, options: o };
}

export async function keysOf(run: JourneyRun, o: JourneyRunOptions, plant?: KeysPlant): Promise<KeysReading | null> {
  const readKeys = (await surface() as unknown as { readKeys?: ReadKeys }).readKeys;
  expect(typeof readKeys, `a keys reading is recorded for the journey ${o.journey}`).toBe('function');
  return readKeys!(run, plant ? { ...o, plant: plant as unknown as Plant } : o);
}

export async function readingOf(run: JourneyRun, o: JourneyRunOptions, plant?: KeysPlant): Promise<KeysReading> {
  const reading = await keysOf(run, o, plant);
  expect(reading, `the passed journey ${o.journey} records a keys reading`).not.toBeNull();
  expect(reading!.journey, 'the keys reading sits beside the journey it walked').toBe(o.journey);
  expect(reading!.run, 'the keys reading names the journey\'s run').toBe(run.run);
  return reading!;
}

export const stepOf = (reading: KeysReading, id: string): KeysStep => {
  const step = reading.steps.find((s) => s.id === id);
  expect(step, `the keys reading holds the ${id} step`).toBeDefined();
  return step!;
};

export const lineOf = (journey: JourneyName, step: string, key: string): number => {
  const lines = readFileSync(join(SHOP, JOURNEYS[journey]), 'utf8').split('\n');
  const at = lines.findIndex((l) => l.trim() === `- id: ${step}`);
  return lines.findIndex((l, i) => i > at && l.trim().startsWith(`${key}:`)) + 1;
};

export async function assertionFails(assertion: () => Promise<void> | void): Promise<Error> {
  try {
    await assertion();
  } catch (error) {
    return error as Error;
  }
  throw Error('the criterion\'s assertion passed on the planted wrong program');
}
