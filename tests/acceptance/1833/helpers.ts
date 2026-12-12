import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join, relative } from 'node:path';

export const AC = {
  1: 'AC1 #1833.a6291366',
  2: 'AC2 #1833.d264a48e',
  3: 'AC3 #1833.3436ed4e',
  4: 'AC4 #1833.95e1859e',
  5: 'AC5 #1833.fb18eabe',
  6: 'AC6 #1833.39fce63d',
  7: 'AC7 #1833.010615cf',
  8: 'AC8 #1833.bff357be',
} as const;

export function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}; this is not a pass`);
}
export function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${why}; this is not a pass`);
}

const made: string[] = [];
export function tempDir(prefix = 'dh1833-'): string {
  const dir = realpathSync(mkdtempSync(join('/tmp', prefix)));
  made.push(dir);
  return dir;
}
export function cleanup(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function onMac(): void {
  if (process.platform !== 'darwin') blocked(`the release app and codesign are macOS's; this is ${process.platform}`);
}

export interface Ran { code: number | null; stdout: string; stderr: string; ms: number; timedOut: boolean }
export function run(cmd: string, args: string[], o: { env?: Record<string, string>; cwd?: string; timeoutMs?: number } = {}): Promise<Ran> {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { env: o.env ?? { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }, cwd: o.cwd ?? '/', stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs ?? 600_000); // deadline: a command still running then is killed, so a hang fails instead of stalling the suite
    child.on('error', (error) => { stderr += String(error); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr, ms: performance.now() - started, timedOut }); });
  });
}
export const shown = (r: Ran) => `exit ${r.code}${r.timedOut ? ' (timed out)' : ''} after ${Math.round(r.ms)} ms\nstdout: ${r.stdout.slice(-2000)}\nstderr: ${r.stderr.slice(-2000)}`;

export interface Release { folder: string; version: string; download: string; archives: { name: string; file: string }[] }
export function release(variable = 'DEEP_1833_RELEASE'): Release {
  const folder = process.env[variable];
  if (!folder) blocked(`no signed release to test: ${variable} names none (the folder \`node scripts/release.mjs tag --out <dir>\` writes: manifest.json and its .sig, the npm archives and DeepBuild-<version>.zip); this Mac has no Developer ID to make one`);
  const manifestPath = join(folder, 'manifest.json');
  if (!existsSync(manifestPath)) blocked(`${variable} names ${folder}, which holds no manifest.json`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { archives: { name: string; file: string }[] };
  const app = manifest.archives.find((a) => a.name === 'DeepBuild.app');
  if (!app) blocked(`the release at ${folder} lists no DeepBuild.app download in its manifest`);
  const version = /^DeepBuild-(.+)\.zip$/.exec(app.file)?.[1];
  if (!version) blocked(`the release's app download ${app.file} isn't named DeepBuild-<version>.zip`);
  return { folder, version, download: join(folder, app.file), archives: manifest.archives };
}

export function developerId(): string {
  const id = process.env.DEEP_1833_DEVELOPER_ID;
  if (!id) {
    const listed = spawnSync('security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' }).stdout?.trim().split('\n').at(-1) ?? 'nothing';
    blocked(`the release's Developer ID isn't named: DEEP_1833_DEVELOPER_ID must hold it as codesign shows it ("Developer ID Application: <name> (<team>)"); this Mac's signing identities: ${listed}`);
  }
  return id;
}

export function unpackApp(zip: string): string {
  const into = join(tempDir('dh1833a-'), 'Applications');
  mkdirSync(into, { recursive: true });
  const r = spawnSync('ditto', ['-x', '-k', zip, into], { encoding: 'utf8' });
  if (r.status !== 0) throw Error(`ditto couldn't unpack ${zip}: ${r.stderr}`);
  return join(into, 'DeepBuild.app');
}

export function extractPackage(tgz: string): string {
  const into = tempDir('dh1833p-');
  const r = spawnSync('tar', ['-xzf', tgz, '-C', into], { encoding: 'utf8' });
  if (r.status !== 0) throw Error(`tar couldn't extract ${tgz}: ${r.stderr}`);
  return join(into, 'package');
}

const MACHO = new Set(['feedface', 'feedfacf', 'cefaedfe', 'cffaedfe', 'cafebabe', 'bebafeca']);
export function machOs(dir: string): string[] {
  const found: string[] = [];
  const walk = (at: string) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && MACHO.has(readFileSync(path).subarray(0, 4).toString('hex'))) found.push(path);
    }
  };
  walk(dir);
  return found;
}

export interface Signature { verified: boolean; verifyText: string; authorities: string[]; adhoc: boolean; requirement: string }
export function signature(path: string): Signature {
  const verify = spawnSync('codesign', ['--verify', '--strict', path], { encoding: 'utf8' });
  const shownSig = spawnSync('codesign', ['-d', '-vvv', '-r-', path], { encoding: 'utf8' });
  const text = `${shownSig.stdout}\n${shownSig.stderr}`;
  return {
    verified: verify.status === 0,
    verifyText: `${verify.stdout}${verify.stderr}`.trim(),
    authorities: [...text.matchAll(/^Authority=(.+)$/gm)].map((m) => m[1]!.trim()),
    adhoc: /^Signature=adhoc$/m.test(text),
    requirement: /^(?:# )?designated => (.+)$/m.exec(text)?.[1]?.trim() ?? '',
  };
}

export function notSignedBy(file: string, id: string, root: string): string | null {
  const s = signature(file);
  const name = relative(root, file);
  if (!s.verified) return `${name} fails codesign --verify --strict: ${s.verifyText}`;
  if (s.authorities[0] !== id) return `${name} doesn't name the release's Developer ID ${JSON.stringify(id)}: it is signed ${s.adhoc ? 'ad hoc' : `by ${JSON.stringify(s.authorities[0] ?? 'nobody')}`}`;
  return null;
}

export function assessment(app: string): { accepted: boolean; source: string; origin: string; text: string } {
  const r = spawnSync('spctl', ['--assess', '--type', 'execute', '-vv', app], { encoding: 'utf8' });
  const text = `${r.stdout}\n${r.stderr}`.trim();
  return { accepted: r.status === 0, source: /^source=(.+)$/m.exec(text)?.[1] ?? '', origin: /^origin=(.+)$/m.exec(text)?.[1] ?? '', text };
}

export const LAUNCHD_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
export function finderEnv(home: string, extra: Record<string, string> = {}): Record<string, string> {
  const { username } = userInfo();
  return { HOME: home, USER: username, LOGNAME: username, TMPDIR: '/tmp/', SHELL: process.env.SHELL ?? '/bin/zsh', PATH: LAUNCHD_PATH, ...extra };
}

export function stopLoginServices(home: string): void {
  const agents = join(home, 'Library', 'LaunchAgents');
  if (!existsSync(agents)) return;
  for (const plist of readdirSync(agents).filter((f) => f.endsWith('.plist'))) {
    spawnSync('launchctl', ['bootout', `gui/${userInfo().uid}/${basename(plist, '.plist')}`], { encoding: 'utf8' });
  }
}
