import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, onTestFinished } from 'vitest';
import { REPO, brief, isObject, type JsonObject, type JsonValue } from '../../1938/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const AC7 = 'AC7 #436.ca9d9474';
export const TIMEOUT = 3_600_000;

export const rowsIn = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);

export function tempWorld(): string {
  const world = realpathSync(mkdtempSync(join(tmpdir(), 'deep-436-ac7-')));
  onTestFinished(() => rmSync(world, { recursive: true, force: true }));
  return world;
}

export function builtDeepShow(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? '120' };
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw Error(`BLOCKED: deep-show doesn't build under scripts/lease (exit ${String(r.status)}): ${(r.stderr ?? '').slice(-3000)}; this is not a pass`);
  return join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), 'debug', 'deep-show');
}

export interface Runner { folder: string; posts: () => string[] }
export function noRunner(world: string): Runner {
  return { folder: join(world, 'private-runner'), posts: () => [] };
}
export function runnerHolding(world: string, tools: string[]): Runner {
  const folder = join(world, 'private-runner');
  mkdirSync(folder);
  copyFileSync(join(HERE, 'fixtures', 'private-runner', 'serve.mjs'), join(folder, 'serve.mjs'));
  writeFileSync(join(folder, 'capabilities.json'), JSON.stringify(tools));
  const log = join(folder, 'posts.log');
  return { folder, posts: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []) };
}

const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3002, ppid: 3000, start: 3_000 }, { pid: 4100, ppid: 3000, start: 1_000 },
];
const YOU = { pid: 3002, start: 3_000 };
const AGENT = 'sess-alpha';
const DOC = '01JB0436D00000000000000001';
const CLAIM = 'claim:01JB0436C00000000000000001';
const requirementId = (n: number): string => `req:01JB0436Q${String(n).padStart(17, '0')}`;

const CRATE: JsonObject = {
  id: 'crate-436', format: 1, profile: 'scene', title: 'Crate', description: 'One wooden crate, exported for each importer.', size: [960, 540], camera: 'cam', safe: 24,
  requires: { modules: { scene3d: '^1' } },
  items: {
    cam: { id: 'cam', name: 'cam', order: 'a0000', kind: 'camera@1', params: { projection: 'perspective', position: [3, 2, 4], target: [0, 0.5, 0], fov: 45 } },
    wood: { id: 'wood', name: 'wood', order: 'a0001', kind: 'material@1', params: { base_color: [0.55, 0.22, 0.15, 1], roughness: 0.8 } },
    crate: { id: 'crate', name: 'crate', order: 'a0002', kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] }, material: 'wood' },
  },
};

export function exportThenVerdict(evidence: string, files: string, outputs: JsonObject, checks: JsonObject[]): JsonObject {
  return {
    evidence, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } },
    sessions: { [AGENT]: { thread: 'thread-alpha', name: 'Claude Code: the crate', process: { pid: 4100, start: 1_000 } } },
    claims: { [CLAIM]: { session: AGENT, deliverables: [DOC], requirements: checks.map((check, i) => ({ id: requirementId(i + 1), check })) } },
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document: CRATE, include: ['issues'] },
      { call: 'export', doc: DOC, out: join(files, 'scene.glb'), video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf: { outputs } },
      { call: 'verdict', claim: CLAIM },
    ],
  };
}
export function requirementRow(verdict: JsonObject, n: number): JsonObject {
  const row = rowsIn(verdict['requirements']).find((r) => r['id'] === requirementId(n));
  expect(row, `the verdict has a row for requirement ${n}: ${brief(verdict)}`).toBeDefined();
  return row!;
}

const FIXTURE = 'parity/io/import-settings.scene';
export interface Imported { verdict: string; asks: string[]; whole: string }
export function importInLane(world: string, profile: string, runner: Runner): Imported {
  const gltf = join(world, 'import-settings.json');
  copyFileSync(join(REPO, 'parity', 'io', 'import-settings.json'), gltf);
  writeFileSync(join(world, 'import-settings.import.json'), '{}');
  const home = join(world, 'home');
  mkdirSync(home);
  const suite = join(world, 'suite.json');
  writeFileSync(suite, JSON.stringify({
    lanes: { import: { runner: ['node', 'scripts/import-lane.mjs'], importer: '~/.deepbuild/import-oracle/importer' } },
    fixtures: [{ name: FIXTURE, lanes: ['import'], backends: [], owner: 'you', profile, gltf, comparisons: ['counts'], twins: [] }],
    waivers: [], expected_failures: [],
  }));
  const request = { lane: 'import', fixture: FIXTURE, twin: null, suite, store: join(world, 'store'), commit: 'a'.repeat(40), planted: null, base: null };
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'import-lane.mjs')], {
    cwd: REPO, input: `${JSON.stringify(request)}\n`, encoding: 'utf8', timeout: 600_000, env: { ...process.env, HOME: home, DEEP_PRIVATE_RUNNER: runner.folder },
  });
  const lines = (r.stdout ?? '').split('\n').filter((line) => line.trim());
  expect(lines.length, `the import lane answers its one request with one line; exit ${String(r.status)}, stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonObject;
  return {
    verdict: String(answer['verdict']),
    asks: rowsIn(answer['asks']).map(({ fixtures: _fixtures, ...ask }) => JSON.stringify(ask)),
    whole: brief(answer, 2500),
  };
}
