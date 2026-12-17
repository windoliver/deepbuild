import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SIZE: [number, number] = [1920, 1080];

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 600) ?? 'undefined';
const tail = (text: string | null | undefined, n: number): string => (text ?? '').slice(-n);

const BUILD = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];

function cargo(cwd: string, targetDir: string): string {
  const run = spawnSync('cargo', BUILD, {
    cwd,
    env: { ...process.env, CARGO_TARGET_DIR: targetDir },
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    // deadline: a release build of deep-show that runs past 15 minutes is stopped and reported, not waited on
    timeout: 900_000,
    killSignal: 'SIGKILL',
  });
  if (run.error) return `cargo ${BUILD.join(' ')} in ${cwd} could not finish: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${BUILD.join(' ')} in ${cwd} exited ${run.status}: ${tail(run.stderr, 3000)}`;
  return '';
}

export function ownShow(into: string): string {
  const targetDir = process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
  const error = cargo(REPO, targetDir);
  if (error === '') copyFileSync(join(targetDir, 'release', 'deep-show'), into);
  return error;
}

function git(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const run = spawnSync('git', args, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // deadline: a git call that hangs for two minutes is reported as BLOCKED instead of holding the lane
    timeout: 120_000,
    killSignal: 'SIGKILL',
  });
  return { status: run.status, stdout: run.stdout ?? '', stderr: `${run.stderr ?? ''}${run.error ? ` ${run.error.message}` : ''}` };
}

export function mergeBase(): { sha: string; error: string } {
  const run = git(['merge-base', 'HEAD', 'origin/main']);
  const sha = run.stdout.trim();
  if (run.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) return { sha: '', error: `git merge-base HEAD origin/main gave no commit: ${tail(run.stderr, 600)}` };
  return { sha, error: '' };
}

export function baseShow(sha: string, into: string): string {
  const root = join(REPO, 'target', 'acceptance-1397-redraft-4688-base');
  const tree = join(root, sha.slice(0, 12));
  const done = join(tree, '.exported');
  if (!existsSync(done)) {
    rmSync(tree, { recursive: true, force: true });
    mkdirSync(tree, { recursive: true });
    const tar = join(root, `${sha.slice(0, 12)}.tar`);
    const archived = git(['archive', '--format=tar', '-o', tar, sha]);
    if (archived.status !== 0) return `git archive ${sha} failed: ${tail(archived.stderr, 600)}`;
    const unpacked = spawnSync('tar', ['-xf', tar, '-C', tree], {
      encoding: 'utf8',
      // deadline: unpacking the merge base's tree for more than five minutes is reported, not waited on
      timeout: 300_000,
      killSignal: 'SIGKILL',
    });
    rmSync(tar, { force: true });
    if (unpacked.status !== 0) return `tar -xf of the merge base ${sha} failed: ${tail(unpacked.stderr, 600)}`;
    writeFileSync(done, `${sha}\n`);
  }
  const targetDir = join(root, 'target');
  const error = cargo(tree, targetDir);
  if (error === '') copyFileSync(join(targetDir, 'release', 'deep-show'), into);
  return error;
}

const FLICKS = 705_600_000;
const MS = FLICKS / 1000;
const REFRESH_HZ = 120;
const PERIOD = FLICKS / REFRESH_HZ;
const SESSION = { id: 'sess-scene', thread: 'thread-scene', layer: 'scene-main', name: 'Test agent: blocks on a ground', process: { pid: 4100, start: 1_000 } };
export const DOC = '01JB1397D00000000000000001';

type V3 = [number, number, number];
const unlit = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } });
const box = (pos: V3, size: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });

export function sceneDoc(): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 10], target: [0, 0.5, 0], fov: 50, near: 0.5, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0.18, 0.32, 0.6, 1], low: [0.72, 0.78, 0.86, 1], ambient_top: [0.3, 0.32, 0.36], ambient_low: [0.1, 0.1, 0.1] } },
    ground_mat: unlit([0.35, 0.33, 0.3]),
    warm_mat: unlit([0.85, 0.4, 0.12]),
    cool_mat: unlit([0.15, 0.45, 0.8]),
    ground: box([0, -0.1, 0], [24, 0.2, 24], 'ground_mat'),
  };
  for (let i = 0; i < 15; i++) items[`block${i}`] = box([2.2 * ((i % 5) - 2), 0.5 + 0.25 * (i % 3), -2.2 * Math.floor(i / 5)], [1, 1 + 0.5 * (i % 3), 1], i % 2 === 0 ? 'warm_mat' : 'cool_mat');
  const full: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) full[id] = { id, name: id, order: `a${String(k++).padStart(3, '0')}`, layer: SESSION.layer, ...item };
  return {
    format: 1, profile: 'scene', title: 'Blocks on a ground', description: 'Fifteen blocks on a ground under a sky, every value finite.', size: SIZE, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } },
    layers: { [SESSION.layer]: { writer: `agent:${SESSION.thread}`, title: SESSION.name, order: 'a0' } },
    items: full,
  };
}

export function scenario(evidence: string, frames: number): JsonObject {
  const calls: JsonObject[] = Array.from({ length: frames }, (_, n) => ({ call: 'render_back', at: (120 + 10 * n) * PERIOD, session: SESSION.id, doc: DOC, t: 0, rev: 0, size: SIZE }));
  return {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: SESSION.process.pid, ppid: 1, start: SESSION.process.start }],
    clock: { refresh_hz: REFRESH_HZ, lead: 2 * MS, check: MS / 2 },
    panels: { main: { rect: [0, 0, SIZE[0], SIZE[1]] } },
    docs: { [DOC]: { panel: 'main', document: sceneDoc() } },
    calls,
  };
}

export interface Rendered {
  unsupported: string;
  problems: string[];
  hashes: string[];
  gpuMs: (number | null)[];
}

export function renders(bin: string, frames: number, what: string, counted: boolean): Rendered {
  const out: Rendered = { unsupported: '', problems: [], hashes: [], gpuMs: [] };
  const evidence = mkdtempSync(join(tmpdir(), 'deep-1397-redraft-4688-'));
  try {
    const run = spawnSync(bin, ['run'], {
      cwd: REPO,
      input: `${JSON.stringify(scenario(evidence, frames))}\n`,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      // deadline: a deep-show run of a few 1080p render-backs that passes five minutes is stopped and fails
      timeout: 300_000,
      killSignal: 'SIGKILL',
    });
    if (run.error || run.status !== 0) {
      out.problems.push(`${what}: deep-show run exited ${run.status ?? run.signal ?? 'unknown'}${run.error ? ` (${run.error.message})` : ''}: ${tail(run.stderr, 1500)}`);
      return out;
    }
    const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
    const answer = lines.length === 1 ? (JSON.parse(lines[0]!) as JsonValue) : null;
    const replies = isObject(answer) && answer['ok'] === true && Array.isArray(answer['replies']) ? answer['replies'] : null;
    if (replies === null || replies.length !== frames) {
      out.problems.push(`${what}: deep-show run answers ok with ${frames} replies, got ${shown(answer ?? (run.stdout ?? '').slice(0, 600))}`);
      return out;
    }
    replies.forEach((reply, k) => {
      const label = `${what}, render-back ${k + 1}`;
      if (!isObject(reply)) { out.problems.push(`${label}: no reply object: ${shown(reply)}`); return; }
      if (reply['code'] === 'unsupported_platform') { out.unsupported = `${label}: render-back of a 3D document answers unsupported_platform here`; return; }
      const snap = reply['outcome'] === 'presented' && Array.isArray(reply['snapshots']) ? reply['snapshots'][0] : undefined;
      if (!isObject(snap) || typeof snap['sha256'] !== 'string') { out.problems.push(`${label}: the frame is not presented with a snapshot: ${shown(reply)}`); return; }
      if (snap['w'] !== SIZE[0] || snap['h'] !== SIZE[1]) out.problems.push(`${label}: the snapshot is ${shown(snap['w'])} x ${shown(snap['h'])}, not ${SIZE[0]} x ${SIZE[1]}`);
      out.hashes.push(snap['sha256']);
      const finite = snap['finite'];
      const ms = isObject(finite) && typeof finite['gpu_ms'] === 'number' && Number.isFinite(finite['gpu_ms']) ? finite['gpu_ms'] : null;
      out.gpuMs.push(ms);
      if (!counted) return;
      if (!isObject(finite) || finite['count'] !== 0) out.problems.push(`${label}: the settled frame carries no frames.finite count of 0: finite is ${shown(finite)}`);
      else if (ms === null) out.problems.push(`${label}: the count's GPU time (finite.gpu_ms) isn't read: ${shown(finite)}`);
    });
    return out;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}
