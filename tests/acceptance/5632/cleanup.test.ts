import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, afterEach, expect, test, vi } from 'vitest';
import { makeFakeChrome } from './fake-chrome.ts';

const sim = vi.hoisted(() => ({ group: 0 }));

const busy = (path: unknown): boolean => {
  if (!sim.group || !basename(String(path)).startsWith('deep-532-chrome-')) return false;
  const ps = spawnSync('ps', ['-A', '-o', 'pgid=,stat='], { encoding: 'utf8' });
  return (ps.stdout ?? '').split('\n').some((line) => {
    const [pgid, stat] = line.trim().split(/\s+/);
    return Number(pgid) === sim.group && !String(stat).startsWith('Z');
  });
};
const stillWriting = (path: unknown): Error => Object.assign(Error(`ENOTEMPTY, Directory not empty: '${String(path)}'`), { code: 'ENOTEMPTY', errno: -66, syscall: 'rm', path: String(path) });
type RmOpts = { maxRetries?: number; retryDelay?: number } | undefined;
const held = (path: unknown, opts: RmOpts): boolean => {
  const n = opts?.maxRetries ?? 0;
  const end = Date.now() + ((n * (n + 1)) / 2) * (opts?.retryDelay ?? 100);
  while (busy(path)) if (Date.now() >= end) return true; // deadline: rm's own retry budget, maxRetries linearly growing delays
  return false;
};

vi.mock('node:fs', async (orig) => {
  const real = await orig<typeof import('node:fs')>();
  const rmSync = (path: import('node:fs').PathLike, opts?: import('node:fs').RmOptions): void => {
    if (held(path, opts as RmOpts)) throw stillWriting(path);
    real.rmSync(path, opts);
  };
  const rmAsync = async (path: import('node:fs').PathLike, opts?: import('node:fs').RmOptions): Promise<void> => {
    if (held(path, opts as RmOpts)) throw stillWriting(path);
    await real.promises.rm(path, opts);
  };
  const rm = (path: import('node:fs').PathLike, a: unknown, b?: unknown): void => {
    const cb = (typeof a === 'function' ? a : b) as (e: Error | null) => void;
    rmAsync(path, typeof a === 'function' ? undefined : (a as import('node:fs').RmOptions)).then(() => cb(null), cb);
  };
  const promises = { ...real.promises, rm: rmAsync };
  return { ...real, rmSync, rm, promises, default: { ...real, rmSync, rm, promises } };
});
vi.mock('node:fs/promises', async (orig) => {
  const real = await orig<typeof import('node:fs/promises')>();
  const fs = await import('node:fs');
  return { ...real, rm: fs.promises.rm, default: { ...real, rm: fs.promises.rm } };
});

const fake = makeFakeChrome();
process.env['CHROME_BIN'] = fake.bin;
process.env['FAKE_CHROME_INFO'] = fake.info;
const { inChrome } = await import('../532/helpers.ts');
const REQUESTS = [{ bake: 'one' }, { bake: 'two' }];
const WANT = { result: { userAgent: 'fake-chrome/5632', replies: [{ echo: { bake: 'one' } }, { echo: { bake: 'two' } }] } };
const started: number[] = [];
const info = (): { pid: number; profile: string } => JSON.parse(readFileSync(fake.info, 'utf8')) as { pid: number; profile: string };
const run = (): Promise<{ result: unknown } | { error: string }> => inChrome('export const bake = (r) => r;', REQUESTS, 30_000).then((result) => ({ result }), (e: unknown) => ({ error: String(e) }));

afterEach(() => {
  vi.restoreAllMocks();
  sim.group = 0;
  delete process.env['FAKE_CHROME_LOCK'];
  if (existsSync(fake.info)) {
    const { pid, profile } = info();
    try { process.kill(-pid, 'SIGKILL'); } catch { void 0; }
    if (existsSync(join(profile, 'Locked'))) chmodSync(join(profile, 'Locked'), 0o700);
    rmSync(profile, { recursive: true, force: true });
    rmSync(fake.info, { force: true });
  }
});
afterAll(() => {
  for (const pid of started) try { process.kill(pid, 'SIGKILL'); } catch { void 0; }
  rmSync(fake.dir, { recursive: true, force: true });
});

test('#5632.73ebe401 inChrome removes the profile only once Chrome\'s process group has exited (or retries), so a Chrome still writing never fails the test', async () => {
  const realKill = process.kill.bind(process);
  let scheduled = false;
  vi.spyOn(process, 'kill').mockImplementation((pid: number, sig?: string | number) => {
    if (existsSync(fake.info) && pid === -info().pid && sig !== 0 && !scheduled) {
      scheduled = true;
      sim.group = info().pid;
      const killer = spawn('/bin/sh', ['-c', `sleep 0.5; kill -s KILL -- -${sim.group}`], { stdio: 'ignore' }); // deadline: Chrome's group takes half a second to exit
      if (killer.pid) started.push(killer.pid);
      return true;
    }
    return realKill(pid, sig);
  });
  const outcome = await run();
  const { profile } = info();
  expect(outcome, 'inChrome keeps the bake it already has while Chrome is still exiting').toEqual(WANT);
  expect(existsSync(profile), `the profile ${profile} is removed once Chrome has exited`).toBe(false);
}, 60_000);

test('#5632.80f231b6 a cleanup that still cannot remove the profile leaves the folder, says so, and keeps the check result', async () => {
  if (process.getuid?.() === 0) throw Error('BLOCKED: running as root, a read-only folder in the profile does not resist removal');
  process.env['FAKE_CHROME_LOCK'] = '1';
  const said: string[] = [];
  const hear = (...args: unknown[]): void => { said.push(args.map(String).join(' ')); };
  for (const m of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(hear);
  for (const s of [process.stdout, process.stderr]) {
    const write = s.write.bind(s);
    vi.spyOn(s, 'write').mockImplementation(((chunk: unknown, ...rest: never[]) => { hear(chunk); return (write as (...a: unknown[]) => boolean)(chunk, ...rest); }) as typeof s.write);
  }
  const outcome = await run();
  const { profile } = info();
  expect(outcome, 'the check result the test already has is kept, not replaced by the cleanup failure').toEqual(WANT);
  expect(existsSync(profile), `the profile ${profile} it could not remove is left in place`).toBe(true);
  expect(said.join('\n'), 'the cleanup says it left the profile, naming it').toContain(basename(profile));
}, 60_000);
