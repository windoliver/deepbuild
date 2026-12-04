// The driver run (#37, #4373): the deep-journey-cdp engine started through host@1 against a stack, under the run's deadline, and
// its report read back with the files it wrote. The browser is DeepBuild's own runtime, so it runs as you, reaching
// only the stack's host; the page it drives is the repo's, served by the stack env-local started from the run's
// checkout. Nothing here is a verdict.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, type Host } from '@deepbuild/supervisor';
import type { Box } from './png.js';
import type { DriverLocator } from './journey.js';
import type { KeyFact } from './keys.js';
import type { LayoutFacts, UsedFact } from './layout.js';

/** The fixed defaults every journey runs with (issue #37, Added Oct 9). */
export interface Profile { width: number; height: number; locale: string; timezone: string; colorScheme: 'light' | 'dark'; reducedMotion: 'reduce' | 'no-preference' }
export const PROFILE: Profile = { width: 1280, height: 720, locale: 'en-US', timezone: 'UTC', colorScheme: 'light', reducedMotion: 'reduce' };

interface JobStep { id: string; line: number | null; deadlineMs: number; timeoutMs: number; actions: unknown[]; expects: unknown[] }
interface JobEnd { id: string; line: number | null; oracle: string; locator?: DriverLocator; text?: string; visible?: boolean }
export interface Job { url: string; profile: Profile; video: boolean; trace: boolean; settle: boolean; layout?: boolean; keys?: { unbounded: boolean; pointer: boolean }; settleMs: number; hold: boolean; virtual_time?: boolean; masks: DriverLocator[]; steps: JobStep[]; endState: JobEnd[] }

interface Control { role: string; name: string; testId?: string }
interface AnimationEntry { target: Control | null; property: string; from: string; to: string; duration: number | null; delay: number; easing: string }
export interface ScreenElement { role: string; name: string; testId: string | null; label: string | null; explicitRole: string | null; tag: string; box: Box }
interface ReportFailure { step: string; line: number | null; assertion: boolean; message: string; selector?: string; screenshot?: string | null; box?: Box | null; action?: string; outside?: boolean; stack?: string | null }
interface ReportStep {
  id: string; index: number; startMs: number; endMs: number | null; outcome: 'passed' | 'failed' | 'overran'; failure: ReportFailure | null;
  route: { path: string; query: string; raw: string } | null; controls: { appeared: Control[]; left: Control[]; changed: Control[] } | null;
  screenshot: string | null; snapshot: string; dom: string[]; animations: AnimationEntry[]; firstFrame: { opacity: number; transform: string } | null;
  masks: { selector: string; box: Box | null; count: number }[]; still: boolean; unstable: Box | null; elements: ScreenElement[];
  expects: { line: number | null; selector: string | null; outcome: string; box: Box | null }[];
  reached?: boolean; used?: UsedFact[]; layout?: LayoutFacts | null; keys?: KeyFact[];
}
interface ReportEnd { id: string; line: number | null; oracle: string; outcome: 'passed' | 'failed' | 'reading'; selector: string | null; box: Box | null; screenshot: string | null; message: string | null; value: string | null; snapshot: string | null }
type ReportError = { kind: 'uncaught'; message: string; at: number; step: string | null } | { kind: 'request'; url: string; status: number | null; unfinished: boolean; at: number; step: string | null };
interface ReportRequest { url: string; method: string; type: string; started: number; ended: number | null; status: number | null; size: number | null; step: string | null; failed: string | null; unfinished: boolean }
export interface Report {
  started: string | null; steps: ReportStep[]; endState: ReportEnd[]; requests: ReportRequest[]; errors: ReportError[]; console: { text: string; at: number; step: string | null }[];
  video: string | null; trace: string | null; redaction: { state: 'complete' | 'incomplete'; since: string | null; sinceMs?: number; field?: string }; secretTyped: boolean; bundle: Record<string, number>;
  ended: number | null; died: string | null; playwright: { started: number; ended: number; own: number };
}
/** A file the run wrote, found by the name its report gives it. */
interface Artifact { name: string; path: string }
export interface DriverRun { report: Report | null; dir: string; artifacts: Artifact[]; exit: { code: number | null; cause: 'exit' | 'deadline' | 'stop'; failed: string | null; output: string }; /** The driver process gone, awaited before its folder is removed. */ settled: Promise<unknown> }

/** Where Playwright installed its browsers: as told, else the cache under this home, else under the account's own home (a run with HOME moved aside still finds them). */
function browsersPath(): string {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  const cache = process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright';
  const homes = [homedir(), userInfo().homedir];
  return homes.map((h) => join(h, cache)).find((p) => existsSync(p)) ?? join(homes[0]!, cache);
}
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
function engine(): string {
  const built = ['release', 'debug'].map((p) => join(REPO, 'target', p, 'deep-journey-cdp')).filter((p) => existsSync(p));
  if (!built.length) throw Error(`BLOCKED: no journey engine is built under ${join(REPO, 'target')}; run cargo build -p deep-journey-cdp first`);
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]!;
}
export function playwrightVersion(): string {
  const read = <T>(f: () => T, fallback: T): T => { try { return f(); } catch { return fallback; } };
  const crate = read(() => /^version = "([^"]+)"/m.exec(readFileSync(join(REPO, 'crates/deep-journey-cdp/Cargo.toml'), 'utf8'))?.[1], undefined) ?? 'unknown';
  const browser = read(() => readdirSync(browsersPath()).filter((d) => /^chromium(_headless_shell)?-\d+$/.test(d)).sort((a, b) => Number(b.split('-').pop()) - Number(a.split('-').pop()))[0], undefined) ?? 'unknown';
  return `deep-journey-cdp ${crate} ${browser}`;
}

/**
 * Starts a process through the host, as you, writing in `dir` and reaching only `hosts`; its exit and output. The
 * deadline isn't armed at the start: `later.arm(ms)` arms it, as a prestarted driver's job arrives.
 */
async function hosted(host: Host, run: string, argv: string[], cwd: string, env: Record<string, string>, dir: string, hosts: string[], stop: AbortSignal | undefined, later: { arm?: (ms: number) => void }): Promise<DriverRun['exit']> {
  const chunks: Buffer[] = [];
  let cause: 'exit' | 'deadline' | 'stop' = 'exit';
  const started = host.start({
    run, argv, cwd, inherit: false, awake: true, env: { ...env, PATH: '/usr/bin:/bin', HOME: join(dir, 'home'), TMPDIR: dir, NO_COLOR: '1', DO_NOT_TRACK: '1' },
    grant: { run_as_you: true, write: [dir], ...(hosts.length ? { hosts } : {}) },
    output: { stdout: (c) => chunks.push(c), stderr: (c) => chunks.push(c) },
  });
  let kill: ReturnType<typeof setTimeout> | undefined;
  const halt = (why: 'deadline' | 'stop'): void => {
    if (cause !== 'exit') return;
    cause = why;
    void started.then((s) => (s.status === 'started' ? host.signal(run, 'SIGTERM') : undefined)).catch(() => undefined);
    kill = setTimeout(() => void started.then((s) => (s.status === 'started' ? host.signal(run, 'SIGKILL') : undefined)).catch(() => undefined), 2000);
  };
  const onStop = (): void => halt('stop');
  if (stop?.aborted) halt('stop');
  stop?.addEventListener('abort', onStop);
  let disarm = (): void => undefined;
  later.arm = (ms) => { disarm(); disarm = after(ms, () => halt('deadline')); };
  try {
    const s = await started;
    if (s.status !== 'started') return { code: null, cause, output: '', failed: `BLOCKED: no ${s.kind} free` };
    const exit = await host.wait(run);
    await host.signal(run, 'SIGKILL').catch(() => undefined);
    return { code: exit.code, cause, output: Buffer.concat(chunks).toString('utf8'), failed: null };
  } catch (error) {
    return { code: null, cause, output: Buffer.concat(chunks).toString('utf8'), failed: error instanceof Error ? error.message : String(error) };
  } finally {
    disarm();
    clearTimeout(kill);
    stop?.removeEventListener('abort', onStop);
  }
}

interface PrestartOptions { host: Host; run: string; hosts: string[]; secrets?: Record<string, string>; stop?: AbortSignal }
/** A driver process started ahead of its job: it boots while the stack comes up, then waits for the job file. */
export interface Prestarted { dir: string; out: string; jobFile: string; running: Promise<DriverRun['exit']>; exited: () => boolean; /** Arms the run's deadline, from when its job is written. */ arm: (ms: number) => void; used: boolean }
export function prestart(o: PrestartOptions): Prestarted {
  const root = join(tmpdir(), 'deep-journeys');
  mkdirSync(root, { recursive: true });
  const dir = mkdtempSync(join(root, 'run-'));
  const out = join(dir, 'out');
  mkdirSync(out, { recursive: true });
  mkdirSync(join(dir, 'home'), { recursive: true });
  const jobFile = join(dir, 'job.json');
  const env: Record<string, string> = { DEEP_JOURNEY_JOB: jobFile, PLAYWRIGHT_BROWSERS_PATH: browsersPath() };
  for (const [name, value] of Object.entries(o.secrets ?? {})) env[`DEEP_JOURNEY_SECRET_${name}`] = value;
  let exited = false;
  // No deadline while the stack comes up: the stack's own ready wait bounds that, and a stack that never comes up cancels the driver.
  const later: { arm?: (ms: number) => void } = {};
  const bin = engine();
  const running = hosted(o.host, o.run, [bin], dirname(bin), env, dir, o.hosts, o.stop, later).finally(() => { exited = true; });
  return { dir, out, jobFile, running, exited: () => exited, arm: (ms) => later.arm?.(ms), used: false };
}
/** Tells a prestarted driver its job won't come (the stack never came up), and waits for it to go. */
export async function cancel(p: Prestarted): Promise<void> {
  writeFileSync(`${p.jobFile}.stop`, '');
  await p.running;
  discard(p);
}

interface DriveOptions { job: Job; deadline: number; /** The driver already started for this run, waiting for its job. */ pre: Prestarted; /** Runs beside the driver, with the run's folder, a reader of its report so far and whether the driver has exited: a planted environment's hook. */ between?: (out: string, report: () => Report | null, exited: () => boolean) => Promise<void> }
/** Runs the driver once: the report read back, with the screenshots, video and trace it wrote. */
export async function drive(o: DriveOptions): Promise<DriverRun> {
  const p = o.pre;
  p.used = true;
  const { dir, out } = p;
  // Written whole, then renamed, so the waiting driver never reads half a job.
  writeFileSync(`${p.jobFile}.part`, JSON.stringify({ ...o.job, out }));
  renameSync(`${p.jobFile}.part`, p.jobFile);
  p.arm(o.deadline);
  const read = (): Report | null => { try { return JSON.parse(readFileSync(join(out, 'report.json'), 'utf8')) as Report; } catch { return null; } };
  const between = o.between ? o.between(out, read, p.exited).catch(() => undefined) : Promise.resolve();
  // A driver that finished its report says so before it exits; its exit then overlaps storing what it wrote.
  let polling = true;
  const finished = (async (): Promise<DriverRun['exit'] | null> => {
    while (polling) { if (existsSync(join(out, 'done'))) return { code: 0, cause: 'exit', failed: null, output: '' }; await new Promise((r) => setTimeout(r, 5)); }
    return null;
  })();
  let exit: DriverRun['exit'];
  try {
    exit = (await Promise.race([p.running, finished])) ?? (await p.running);
  } finally {
    polling = false;
  }
  await between;
  const report = read();
  const artifacts: Artifact[] = readdirSync(out).filter((f) => f.endsWith('.png') || f.endsWith('.webm')).map((name) => ({ name, path: join(out, name) }));
  if (existsSync(join(out, 'trace.zip'))) artifacts.push({ name: 'trace.zip', path: join(out, 'trace.zip') });
  return { report, dir, artifacts, exit, settled: p.running };
}
/** Removes a run's folder once its artifacts are in the store. */
export function discard(run: { dir: string }): void { rmSync(run.dir, { recursive: true, force: true }); }
