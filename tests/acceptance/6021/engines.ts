import { spawnSync } from 'node:child_process';
import { chmodSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { REPO, tempFolder, type Ran } from '../5965/engine.ts';

const OWN_HOME = homedir();

export interface Row { path: string; url: string; sha256: string; size: number }

function lockRow(pattern: RegExp, what: string): Row {
  const lock = JSON.parse(readFileSync(join(REPO, 'scripts', 'fetch-lock.json'), 'utf8')) as { files: Row[] };
  const rows = lock.files.filter((row) => pattern.test(row.path));
  if (rows.length !== 1) throw Error(`BLOCKED: scripts/fetch-lock.json lists ${rows.length} rows for ${what}, not one`);
  return rows[0]!;
}

export const linuxPin = (): Row => lockRow(/\/Godot_v4\.5-stable_linux\.x86_64\.zip$/, 'the 4.5-stable Linux x86_64 editor');
export const macPin = (): Row => lockRow(/\/Godot_v4\.5-stable_macos\.universal\.zip$/, 'the 4.5-stable macOS editor');
export const zipName = (row: Row): string => basename(row.path);

export function onLinuxX64(): void {
  if (process.platform !== 'linux' || process.arch !== 'x64') throw Error(`BLOCKED: this is read on Linux x86_64, and this host is ${process.platform} ${process.arch}`);
}

export function onMacOs(): void {
  if (process.platform !== 'darwin') throw Error(`BLOCKED: this is read on macOS, and this host is ${process.platform} ${process.arch}`);
}

export function ownFetched(row: Row): string {
  const file = join(OWN_HOME, '.deepbuild', 'fetched', row.path);
  if (!existsSync(file)) throw Error(`BLOCKED: the pinned engine isn't on this machine: ~/.deepbuild/fetched/${row.path}`);
  return file;
}

export function placeZip(home: string, row: Row): string {
  const to = join(home, '.deepbuild', 'fetched', row.path);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(ownFetched(row), to, constants.COPYFILE_FICLONE);
  return to;
}

let unpacked: string | undefined;
function linuxProgram(): string {
  if (unpacked) return unpacked;
  onLinuxX64();
  const dir = tempFolder('linux-engine');
  const unzip = spawnSync('unzip', ['-q', '-o', ownFetched(linuxPin()), '-d', dir], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (unzip.status !== 0) throw Error(`BLOCKED: unzip of the pinned Linux engine exited ${String(unzip.status)}: ${unzip.error?.message ?? unzip.stderr.slice(-1000)}`);
  const program = join(dir, zipName(linuxPin()).replace(/\.zip$/, ''));
  if (!existsSync(program)) throw Error(`BLOCKED: the pinned Linux engine's zip holds no ${basename(program)}: ${readdirSync(dir).join(', ')}`);
  chmodSync(program, 0o755);
  return (unpacked = program);
}

export function runLinuxEngine(args: string[], cwd: string, home = tempFolder('engine-home')): Ran {
  const env = { PATH: '/usr/bin:/bin', HOME: home, TMPDIR: tempFolder('engine-tmp') };
  const run = spawnSync(linuxProgram(), ['--headless', '--disable-crash-handler', ...args], { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  if (run.error && !run.signal) throw Error(`BLOCKED: the pinned Linux engine didn't run: ${run.error.message}`);
  const output = `${run.stdout}\n${run.stderr}`;
  return { status: run.status, signal: run.signal, stdout: run.stdout, output, errors: output.split('\n').filter((line) => /ERROR/.test(line)) };
}

export function runPackageAloneOnLinux(file: string): Ran {
  const dir = tempFolder('package-alone');
  copyFileSync(file, join(dir, basename(file)));
  return runLinuxEngine(['--main-pack', basename(file)], dir);
}
