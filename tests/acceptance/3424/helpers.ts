import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import type { JourneyRun, JourneyRunOptions, LayoutProfile, LayoutReading, Plant } from '../../../packages/checks-journey/src/index.ts';
import { openEvidenceStore, type EvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openRecord, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

export const SHOP = fileURLToPath(new URL('./fixtures/shop/', import.meta.url));
export const CHECKOUT = '.deepbuild/journeys/checkout.yaml';
export const PROFILES = {
  fixed: { width: 1280, height: 720, theme: 'light' },
  narrow: { width: 390, height: 844, theme: 'light' },
  dark: { width: 1280, height: 720, theme: 'dark' },
  'narrow-dark': { width: 390, height: 844, theme: 'dark' },
} as const;
export const DAY = 86_400_000;

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key === 'AI_AGENT') delete process.env[key];
const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh3424-${tag}-`));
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
  try { return /\/tmp\/dh3424-/.test(execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })); } catch { return false; }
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

export type Flag = 'pay-at-500' | 'pay-wraps' |'dark-333' | 'dark-4.5' | 'overlap-12' | 'stacked' | 'no-pay';
export function shop(flags: Flag[] = []): string {
  const dir = join(tempDir('checkout'), 'shop');
  cpSync(SHOP, dir, { recursive: true });
  writeFileSync(join(dir, 'build.json'), `${JSON.stringify({ flags })}\n`);
  const done = join(dir, '.deepbuild/done.yaml');
  writeFileSync(done, readFileSync(done, 'utf8').replace('up: "node server.mjs"', `up: "${process.execPath} server.mjs"`));
  checkouts.push(dir);
  return dir;
}

export type Surface = typeof import('../../../packages/checks-journey/src/index.ts');
export const surface = (): Promise<Surface> => import('../../../packages/checks-journey/src/index.ts');

let runs = 0;
export function options(w: World, dir: string, plant?: Plant): JourneyRunOptions {
  runs += 1;
  const run = `run:01KB${String(Date.now()).slice(-8)}${String(runs).padStart(14, '0')}`;
  return { host: w.sup, evidence: w.evidence, run, checkout: dir, journey: CHECKOUT, trees: { checkout: dir, digests: {}, worktree: join(tempDir('worktree'), 'repo'), others: [] }, ...(plant ? { plant } : {}) };
}

export async function passedCheckout(w: World, flags: Flag[]): Promise<{ run: JourneyRun; options: JourneyRunOptions }> {
  const { runJourney } = await surface();
  const o = options(w, shop(flags));
  const run = await runJourney(o);
  expect(run.outcome, `the checkout journey passes at 1280 x 720 light with ${JSON.stringify(flags)}: ${JSON.stringify(run.failures)}`).toBe('passed');
  return { run, options: o };
}

export async function layoutOf(run: JourneyRun, o: JourneyRunOptions, plant?: Plant): Promise<LayoutReading | null> {
  const { readLayout } = await surface();
  expect(typeof readLayout, `a layout reading is recorded for the journey ${o.journey}`).toBe('function');
  return readLayout(run, plant ? { ...o, plant } : o);
}

export async function readingOf(run: JourneyRun, o: JourneyRunOptions, plant?: Plant): Promise<LayoutReading> {
  const reading = await layoutOf(run, o, plant);
  expect(reading, `the passed journey ${o.journey} records a layout reading`).not.toBeNull();
  expect(reading!.profiles.map((p) => p.name).sort(), `the journey ${o.journey} is read at four profiles`).toEqual(Object.keys(PROFILES).sort());
  return reading!;
}

export const profile = (reading: LayoutReading, name: keyof typeof PROFILES): LayoutProfile => reading.profiles.find((p) => p.name === name)!;
export const findingsOf = (p: LayoutProfile) => p.steps.flatMap((s) => s.findings.map((f) => ({ step: s.id, ...f })));

export async function assertionFails(assertion: () => Promise<void> | void): Promise<Error> {
  try {
    await assertion();
  } catch (error) {
    return error as Error;
  }
  throw Error('the criterion\'s assertion passed on the planted wrong program');
}
