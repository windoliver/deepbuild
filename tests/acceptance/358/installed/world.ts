import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { packageDigest } from '../../../../packages/extension-host/src/index.ts';
import { captureWindow, ocr, probeBinary, reads, sees } from '../../1454/helpers.ts';
import * as t26 from '../../26/helpers.ts';

export { t26 };
export const REPO = t26.REPO;
export const VIEW = 'ext.burn358.view';
export const PACKAGE = 'test/burn358';
export const HOST_BIN = 'deep-panel-host';
const CARGO_ENV = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
const debug = (name: string): string => join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', name);

export const pause = (ms: number): Promise<void> => new Promise((resolve) => {
  // deadline: the pause between two reads of a poll that has its own deadline
  setTimeout(resolve, ms);
});
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

let built: { app: string; host: string } | undefined;
export function binaries(): { app: string; host: string } {
  expect(process.platform, 'the real app runs on macOS here').toBe('darwin');
  if (built) return built;
  const result = spawnSync('cargo', ['build', '--locked', '-p', 'deep-app', '--bin', 'deep-app', '-p', 'deep-panel-host', '--bin', 'deep-panel-host', '-p', 'deep-replica', '--bin', 'deep-replica', '-p', 'deep-show', '--bin', 'deep-show', '-p', 'deep-hook', '--bin', 'deep-hook'], { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(result.status, `BLOCKED: the build failed: ${result.error?.message ?? result.stderr.slice(-2000)}`).toBe(0);
  built = { app: debug('deep-app'), host: debug(HOST_BIN) };
  return built;
}

export function cpuSeconds(pid: number): number | null {
  const out = spawnSync('/bin/ps', ['-o', 'cputime=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
  const match = /^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(out);
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

export interface Proc { pid: number; ppid: number; comm: string }
export function processes(): Proc[] {
  const out = spawnSync('/bin/ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8', maxBuffer: 1 << 24 }).stdout;
  return out.split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line)).filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), comm: m[3]!.trim() }));
}
export const argsOf = (pid: number): string => spawnSync('/bin/ps', ['-ww', '-o', 'args=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
export const panelDirOf = (args: string): string | undefined => / --panel (\S+)/.exec(args)?.[1];
export const hostsUnder = (appPid: number): Proc[] => processes().filter((p) => p.ppid === appPid && p.comm.split('/').at(-1) === HOST_BIN);

export function burnSource(iterations: number, shown: string): string {
  return `import { View, div } from "@deepbuild/panel";

let spin = 7;
for (let i = 0; i < ${iterations}; i += 1) { spin = (spin * 31 + i) & 65535; }
const SHOWN = "${shown}" + (spin < 0 ? "!" : "");

export default class Burn extends View {
  render() {
    return div().size_full().p(8).bg("#ffffff").text_color("#111111").child(SHOWN);
  }
}
`;
}

const hostRunCpu = async (host: string, source: string): Promise<number> => {
  const dir = t26.tempDir();
  writeFileSync(join(dir, 'main.js'), source);
  const ran = await t26.run('/usr/bin/time', ['-p', host, 'run', '--panel', dir, '--renders', '1', '--out', join(dir, 'out.json')], { timeoutMs: 300_000 });
  expect(ran.code, `BLOCKED: the panel host alone didn't run the test panel: ${ran.stderr.slice(-1500)}`).toBe(0);
  const user = /^user\s+([\d.]+)$/m.exec(ran.stderr), sys = /^sys\s+([\d.]+)$/m.exec(ran.stderr);
  expect(user && sys, `BLOCKED: /usr/bin/time gave no CPU times: ${ran.stderr.slice(-500)}`).toBeTruthy();
  return Number(user![1]) + Number(sys![1]);
};

export interface Burn { iterations: number; seconds: number }
export async function calibrate(host: string, target = 5): Promise<Burn> {
  const quiet = await hostRunCpu(host, burnSource(0, 'calibrating'));
  const probe = 20_000_000;
  const some = (await hostRunCpu(host, burnSource(probe, 'calibrating'))) - quiet;
  expect(some, `BLOCKED: ${probe} iterations of the script's loop took no measurable CPU (${some} s)`).toBeGreaterThan(0.05);
  const iterations = Math.min(4_000_000_000, Math.ceil((probe * target) / some));
  const seconds = (await hostRunCpu(host, burnSource(iterations, 'calibrating'))) - quiet;
  expect(seconds, `BLOCKED: the loading cost meant to be ${target} s of CPU measured ${seconds} s`).toBeGreaterThan(target * 0.6);
  return { iterations, seconds };
}

export interface World { home: string; hub: t26.Hub; panelDir: string; text: string }
export async function world(iterations: number): Promise<World> {
  const { home } = t26.makeHome();
  const hub = await t26.startHub(home);
  const version = (JSON.parse(readFileSync(join(REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  writeFileSync(join(t26.rootOf(home), 'setup-finished.json'), JSON.stringify({ version }));
  const text = `Burn panel ${randomInt(1000, 9999)}`;
  const dir = join(t26.tempDir(), 'burn358');
  mkdirSync(join(dir, 'panel'), { recursive: true });
  writeFileSync(join(dir, 'panel', 'main.js'), burnSource(iterations, text));
  writeFileSync(join(dir, 'index.ts'), `export default async function (deep: any): Promise<void> {
  await deep.registerView('${VIEW}', 'panel', 'sidebar');
}
`);
  const manifest: Record<string, unknown> = {
    id: PACKAGE, version: '1.0.0', digest: '', access: { words: ['record'] },
    panels: [{ name: VIEW, area: 'sidebar' }], requires: { preview: ['deep.registerView'] },
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const installed = await t26.deep(home, ['install', dir]);
  if (/platform sandbox: it exited \(SIG/.test(installed.stderr)) throw Error(`BLOCKED: this Mac can't run a sandboxed package, so nothing installed loads: ${installed.stderr.trim().slice(-300)}`);
  expect(installed.code, `panel ${VIEW}: \`deep install\` of its package failed: ${installed.stdout}${installed.stderr}`).toBe(0);
  return { home, hub, panelDir: join(dir, 'panel'), text };
}

export interface App { child: ChildProcess; pid: number; err: () => string }
export function launch(binary: string, home: string): App {
  const child = spawn(binary, [], { cwd: REPO, env: t26.childEnv(home), stdio: ['ignore', 'ignore', 'pipe'] });
  t26.own(child.pid);
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err += d; });
  return { child, pid: child.pid!, err: () => err };
}
export async function stop(app: App, hosts: number[]): Promise<void> {
  if (app.child.exitCode === null && app.child.signalCode === null) app.child.kill('SIGTERM');
  for (let tries = 0; tries < 60 && app.child.exitCode === null && app.child.signalCode === null; tries++) await pause(50);
  if (app.child.exitCode === null && app.child.signalCode === null) app.child.kill('SIGKILL');
  for (const pid of hosts) {
    if (!t26.alive(pid)) continue;
    try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  }
}

export async function poll<T>(read: () => T | undefined, ms: number, every = 200): Promise<T | undefined> {
  for (let tries = Math.ceil(ms / every); tries > 0; tries--) {
    const found = read();
    if (found !== undefined) return found;
    await pause(every);
  }
  return read();
}

export const sameScript = (dir: string | undefined, panelDir: string): boolean =>
  dir !== undefined && existsSync(join(dir, 'main.js')) && sha256(readFileSync(join(dir, 'main.js'))) === sha256(readFileSync(join(panelDir, 'main.js')));

const probe = async <T>(...args: string[]): Promise<T> => {
  const bin = await probeBinary();
  return new Promise((resolve, reject) => {
    execFile(bin, args, { maxBuffer: 1 << 26 }, (error, stdout, stderr) => (error ? reject(Error(`probe ${args.join(' ')}: ${error.message} ${stderr}`)) : resolve(JSON.parse(stdout) as T)));
  });
};

export async function windowReads(app: App, text: string, ms: number): Promise<{ shown: boolean; saw: string }> {
  let saw = '';
  for (let tries = Math.ceil(ms / 1000); tries > 0; tries--) {
    const windows = await probe<{ id: number; frame: number[] }[]>('windows', String(app.pid)).catch(() => []);
    const main = [...windows].sort((a, b) => b.frame[2]! * b.frame[3]! - a.frame[2]! * a.frame[3]!)[0];
    if (main) {
      await probe('place', String(app.pid), '1512', '982').catch(() => undefined);
      await probe('front', String(app.pid)).catch(() => undefined);
      const lines = await ocr(await captureWindow(main.id, join(t26.tempDir(), 'window.png')));
      if (reads(lines, text)) return { shown: true, saw: sees(lines) };
      saw = sees(lines);
    } else saw = 'no window';
    await pause(1000);
  }
  return { shown: false, saw };
}
