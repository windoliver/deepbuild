import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO, isObject, shown, type JsonObject, type JsonValue } from '../433/helpers.ts';
import type { Size, V2, V3 } from './helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

export const RELEASE = { tag: '4.5-stable' } as const;

interface Build { url: string; sha256: string; size: number; binary: string }
const BUILDS: Record<string, Build> = {
  'darwin': {
    url: 'https://github.com/godotengine/godot/releases/download/4.5-stable/Godot_v4.5-stable_macos.universal.zip',
    sha256: 'abb7cabe99fead0bd63ce03bd8c611734b2941f9b90051e8e3b5c6691527954d',
    size: 159_601_985,
    binary: 'Godot.app/Contents/MacOS/Godot',
  },
  'linux-x64': {
    url: 'https://github.com/godotengine/godot/releases/download/4.5-stable/Godot_v4.5-stable_linux.x86_64.zip',
    sha256: 'c7316e1fd782ad276a4d985a7673b5976eaaa8d90561a2bea5289210dc53e9ba',
    size: 69_032_926,
    binary: 'Godot_v4.5-stable_linux.x86_64',
  },
};

export interface EngineCase { id: string; size: Size; written: JsonObject; points: V3[] }
interface EngineCaseSeen { id: string; viewport: V2; fov: number; keep_aspect: number; near: number; far: number; points: V2[] }
interface EngineRecord { version: JsonObject; cases: EngineCaseSeen[] }

const buildHere = (): Build | undefined => (process.platform === 'darwin' ? BUILDS['darwin'] : process.platform === 'linux' && process.arch === 'x64' ? BUILDS['linux-x64'] : undefined);

function fetched(build: Build): { file?: string; blocked?: string } {
  const lock = JSON.parse(readFileSync(join(REPO, 'scripts', 'fetch-lock.json'), 'utf8')) as { files?: JsonObject[] };
  const row = (lock.files ?? []).find((r) => r['url'] === build.url);
  if (!row) return { blocked: `scripts/fetch-lock.json lists no row for ${build.url}, so the pinned engine can't be fetched` };
  if (row['sha256'] !== build.sha256 || row['size'] !== build.size) return { blocked: `scripts/fetch-lock.json pins ${build.url} at ${shown(row['sha256'])} (${shown(row['size'])} bytes), not the release's ${build.sha256} (${build.size} bytes)` };
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'fetch-lock.mjs'), 'fetch', build.url], { cwd: REPO, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (run.status !== 0) return { blocked: `scripts/fetch-lock.mjs fetch ${build.url} exited ${String(run.status)}: ${`${run.stdout ?? ''}${run.stderr ?? ''}`.trim().slice(-1500)}` };
  return { file: join(homedir(), '.deepbuild', 'fetched', String(row['path'])) };
}

export function observe(work: string, cases: EngineCase[]): { blocked?: string; record?: EngineRecord } {
  const build = buildHere();
  if (!build) return { blocked: `no pinned ${RELEASE.tag} engine build runs on ${process.platform}-${process.arch}` };
  const got = fetched(build);
  if (!got.file) return { blocked: got.blocked! };
  const root = join(work, 'engine');
  const bin = join(root, 'bin');
  const project = join(root, 'project');
  const home = join(root, 'home');
  for (const d of [bin, project, home]) mkdirSync(d, { recursive: true });
  const unzip = spawnSync('unzip', ['-q', '-o', got.file, '-d', bin], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (unzip.status !== 0) return { blocked: `unzip of the pinned engine exited ${String(unzip.status)}: ${unzip.error?.message ?? (unzip.stderr ?? '').slice(-1000)}` };
  writeFileSync(join(project, 'project.godot'), 'config_version=5\n');
  copyFileSync(join(HERE, 'engine', 'oracle.gd'), join(project, 'oracle.gd'));
  const input = join(root, 'cases.json');
  const output = join(root, 'seen.json');
  writeFileSync(input, JSON.stringify(cases));
  const run = spawnSync(join(bin, build.binary), ['--headless', '--path', project, '--script', 'res://oracle.gd', '--', input, output], {
    cwd: root, env: { ...process.env, HOME: home }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL',
  });
  if (!existsSync(output)) return { blocked: `the engine wrote no observations (exit ${String(run.status)}, ${run.signal ?? 'no signal'}): ${run.error?.message ?? `${run.stdout ?? ''}${run.stderr ?? ''}`.slice(-2000)}` };
  const record = JSON.parse(readFileSync(output, 'utf8')) as JsonValue;
  if (!isObject(record) || !isObject(record['version']) || !Array.isArray(record['cases'])) return { blocked: `the engine's observations are unreadable: ${shown(record)}` };
  return { record: record as unknown as EngineRecord };
}

export function versionProblems(record: EngineRecord): string[] {
  const v = record.version;
  return v['major'] === 4 && v['minor'] === 5 && v['patch'] === 0 && v['status'] === 'stable' ? [] : [`the engine reports version ${shown(v)}, not ${RELEASE.tag}`];
}
