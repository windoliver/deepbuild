import { spawnSync } from 'node:child_process';
import { existsSync, constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const OWN_HOME = homedir();

export interface Pin { path: string; sha256: string; size: number }
export interface Ran { status: number | null; signal: NodeJS.Signals | null; stdout: string; output: string; errors: string[] }

const folders: string[] = [];
export function tempFolder(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-5965-${tag}-`)));
  folders.push(dir);
  return dir;
}
export function removeTempFolders(): void {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function pinnedEngine(): Pin {
  const lock = JSON.parse(readFileSync(join(REPO, 'scripts', 'fetch-lock.json'), 'utf8')) as { files: Pin[] };
  const zip = process.platform === 'linux' ? /4\.5-stable_linux\.x86_64\.zip$/ : /4\.5-stable_macos\.universal\.zip$/;
  const rows = lock.files.filter((row) => zip.test(row.path));
  if (rows.length !== 1) throw Error(`BLOCKED: scripts/fetch-lock.json lists ${rows.length} rows for the 4.5-stable ${process.platform === 'linux' ? 'Linux x86_64' : 'macOS'} editor, not one`);
  return rows[0]!;
}

export const fetchedIn = (home: string, pin: Pin): string => join(home, '.deepbuild', 'fetched', pin.path);

export function ownZip(): string {
  if (process.platform !== 'darwin' && `${process.platform} ${process.arch}` !== 'linux x64') throw Error(`BLOCKED: the pinned engine is a macOS or a Linux x86_64 build, and this host is ${process.platform} ${process.arch}`);
  const file = fetchedIn(OWN_HOME, pinnedEngine());
  if (!existsSync(file)) throw Error(`BLOCKED: the pinned engine isn't on this machine: ~/.deepbuild/fetched/${pinnedEngine().path}`);
  return file;
}

export function placeEngine(home: string): string {
  const to = fetchedIn(home, pinnedEngine());
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(ownZip(), to, constants.COPYFILE_FICLONE);
  return to;
}

let unpacked: string | undefined;
function engineBinary(): string {
  if (unpacked) return unpacked;
  const dir = tempFolder('engine');
  const unzip = spawnSync('/usr/bin/unzip', ['-q', '-o', ownZip(), '-d', dir], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (unzip.status !== 0) throw Error(`BLOCKED: unzip of the pinned engine exited ${String(unzip.status)}: ${unzip.error?.message ?? unzip.stderr.slice(-1000)}`);
  if (process.platform === 'linux') return (unpacked = join(dir, basename(ownZip(), '.zip')));
  const app = readdirSync(dir).find((name) => name.endsWith('.app'));
  if (!app) throw Error(`BLOCKED: the pinned engine's zip holds no app: ${readdirSync(dir).join(', ')}`);
  const macos = join(dir, app, 'Contents', 'MacOS');
  return (unpacked = join(macos, readdirSync(macos)[0]!));
}

export function runEngine(args: string[], cwd: string, home = tempFolder('engine-home')): Ran {
  const env = { PATH: '/usr/bin:/bin', HOME: home, TMPDIR: tempFolder('engine-tmp') };
  const run = spawnSync(engineBinary(), ['--headless', '--disable-crash-handler', ...args], { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  if (run.error && !run.signal) throw Error(`BLOCKED: the pinned engine didn't run: ${run.error.message}`);
  const output = `${run.stdout}\n${run.stderr}`;
  return { status: run.status, signal: run.signal, stdout: run.stdout, output, errors: output.split('\n').filter((line) => /ERROR/.test(line)) };
}

export function importAsTheAuthor(project: string, home = tempFolder('author-home')): void {
  const tries: string[] = [];
  while (tries.length < 3) {
    rmSync(join(project, '.godot'), { recursive: true, force: true });
    const ran = runEngine(['--path', project, '--import'], project, home);
    if (ran.status === 0 && ran.errors.length === 0) return;
    tries.push(`exit ${String(ran.status)}, signal ${String(ran.signal)}: ${ran.errors.slice(0, 5).join(' | ')}`);
  }
  throw Error(`BLOCKED: the pinned engine didn't import the author's own project in three tries: ${tries.join('; ')}`);
}

export function runPackageAlone(file: string): Ran {
  const dir = tempFolder('package-alone');
  copyFileSync(file, join(dir, basename(file)));
  return runEngine(['--main-pack', basename(file)], dir);
}
