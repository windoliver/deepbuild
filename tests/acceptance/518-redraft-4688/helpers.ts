import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ID = '#518.b0585e2f';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const LIMIT = 1.05;
export const SECONDS = 10;
export const RATE = 60;
export const FRAMES = SECONDS * RATE;
const FLICKS = 705_600_000;
const SR = 48_000;
const DOC = '01JB518R000000000000000001';

export type Obj = { [key: string]: any };
export type Fingerprint = { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null };
export type Load = { start: number; end: number };
export type Verdict = { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; limit: number; runs: number[]; margin?: number };
type Reference = { name: string; model: string; chip: string; memoryBytes: number; cores: number };
type Mark = { at: number; ticks: unknown };
export type Bench = {
  references: Reference[];
  fingerprint(): Fingerprint;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Fingerprint; loads: Load[]; idle: (number | null)[] }): Verdict;
};
export const bench = (): Promise<Bench> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Bench>;

const made: string[] = [];
const trees: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-518r-${tag}-`)));
  made.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const tree of trees.splice(0)) git('worktree', 'remove', '--force', tree);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const realLoadavg = os.loadavg;
export function plantLoad(): number {
  const planted = os.cpus().length + 4;
  os.loadavg = () => [planted, planted, planted];
  syncBuiltinESMExports();
  return planted;
}
export function restoreLoad(): void {
  os.loadavg = realLoadavg;
  syncBuiltinESMExports();
}
export const loadNow = (): number => os.loadavg()[0]!;

export function unfit(b: Bench, m: Fingerprint): string | null {
  const why: string[] = [];
  if (!b.references.some((r) => r.model === m.model && r.chip === m.chip && r.memoryBytes === m.memoryBytes))
    why.push(`${m.model ?? 'no model'} / ${m.chip ?? 'no chip'} / ${m.memoryBytes ?? 'no'} bytes is none of the reference Macs (${b.references.map((r) => r.name).join(', ')})`);
  if (m.power !== 'ac') why.push(`power is ${m.power ?? 'unknown'}, not mains`);
  if (m.lowPowerMode !== false) why.push(`Low Power Mode is ${m.lowPowerMode === null ? 'unknown' : 'on'}`);
  if (m.thermalState !== 'nominal') why.push(`the thermal state is ${m.thermalState ?? 'unknown'}, not nominal`);
  if (!m.macosBuild) why.push('the macOS build is missing');
  return why.length ? why.join('; ') : null;
}

function git(...args: string[]): { status: number | null; out: string; err: string } {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', timeout: 120_000 }); // deadline: a local git read or a worktree add
  return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}
export function mergeBase(): { sha: string; how: string } {
  const head = git('rev-parse', 'HEAD');
  if (head.status !== 0) throw Error(`BLOCKED: ${REPO} is not a git checkout, so the merge base can't be resolved: ${head.err}`);
  const base = git('merge-base', 'HEAD', 'origin/main');
  if (base.status !== 0) throw Error(`BLOCKED: git merge-base HEAD origin/main failed: ${base.err}`);
  if (base.out !== head.out) return { sha: base.out, how: 'git merge-base HEAD origin/main' };
  const parent = git('rev-parse', 'HEAD^1');
  if (parent.status !== 0) throw Error(`BLOCKED: HEAD is origin/main and has no first parent: ${parent.err}`);
  return { sha: parent.out, how: 'HEAD^1, since HEAD is on origin/main' };
}

const NOT_BUILT = [':(exclude)tests', ':(exclude)docs', ':(exclude)scripts'];
export function sameSources(sha: string): boolean {
  const diff = git('diff', '--quiet', sha, '--', '.', ...NOT_BUILT);
  if (diff.status !== 0 && diff.status !== 1) throw Error(`BLOCKED: git diff against the merge base ${sha} failed: ${diff.err}`);
  const added = git('ls-files', '--others', '--exclude-standard', '--', '.', ...NOT_BUILT);
  if (added.status !== 0) throw Error(`BLOCKED: git ls-files failed: ${added.err}`);
  return diff.status === 0 && added.out === '';
}

const targetOf = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
function cargoBuild(cwd: string, what: string): void {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0', CARGO_TARGET_DIR: targetOf() };
  const r = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 900_000 }); // deadline: one deep-show build
  if (r.error || r.status !== 0) throw Error(`BLOCKED: cargo build --locked --bin deep-show ${what} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking waiting|Finished|Download/.test(l)).join('\n').slice(-3000)}`);
}

export function buildShow(): string {
  cargoBuild(REPO, 'in this checkout');
  const bin = join(tempDir('bin'), 'deep-show');
  copyFileSync(join(targetOf(), 'debug', 'deep-show'), bin);
  return bin;
}

export type Side = { bin: string; cwd: string; how: string };
export function baseShow(sha: string, change: string): Side {
  if (sameSources(sha)) return { bin: change, cwd: REPO, how: 'every built source equals the merge base\'s, so this build is the merge base\'s build' };
  const src = join(tempDir('base'), 'src');
  const add = git('worktree', 'add', '--detach', src, sha);
  if (add.status !== 0) throw Error(`BLOCKED: git worktree add at the merge base ${sha} failed: ${add.err}`);
  trees.push(src);
  cargoBuild(src, `at the merge base ${sha}`);
  const bin = join(tempDir('base-bin'), 'deep-show');
  copyFileSync(join(targetOf(), 'debug', 'deep-show'), bin);
  copyFileSync(change, join(targetOf(), 'debug', 'deep-show'));
  return { bin, cwd: src, how: 'built at the merge base in a worktree' };
}

function tone(): Buffer {
  const n = SECONDS * SR;
  const b = Buffer.alloc(44 + n * 8);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + n * 8, 4); b.write('WAVEfmt ', 8, 'ascii'); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 8, 28); b.writeUInt16LE(8, 32);
  b.writeUInt16LE(32, 34); b.write('data', 36, 'ascii'); b.writeUInt32LE(n * 8, 40);
  for (let i = 0; i < n; i++) for (const c of [0, 1]) b.writeFloatLE(0.2 * Math.sin((2 * Math.PI * (440 + 220 * c) * i) / SR), 44 + 8 * i + 4 * c);
  return b;
}

function scenario(evidence: string, out: string): Obj {
  const wav = tone();
  const sha = createHash('sha256').update(wav).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), wav);
  const frame = FLICKS / RATE;
  const rect = (id: string, box: number[], role: string, order: string): Obj => ({ id, kind: 'rect@1', name: id, order, params: { box, paint: { fill: { role } } } });
  const document = {
    format: 1, id: 'film-518', profile: 'film', title: 'Hand-off budget film', description: 'A bar crossing a 1080p60 frame over a stereo tone.', size: [1920, 1080], camera: 'cam',
    transport: { span: FRAMES * frame, frame_rate: [RATE, 1], sample_rate: SR },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'cam', order: 'a0', params: { projection: 'orthographic', target: [960, 540, 0], view_width: 1920 } },
      back: rect('back', [0, 0, 1920, 1080], 'muted', 'a1'), bar: rect('bar', [100, 0, 48, 1080], 'accent', 'a2'),
    },
    channels: { bar: { target: 'items/bar/params/box/0', type: 'f32', keys: { k0: { t: 0, value: 100, interp: 'linear' }, k1: { t: FRAMES * frame, value: 100 + FRAMES, interp: 'linear' } } } },
    assets: { sound: { sha256: sha, license: { id: 'CC0-1.0', shareable: true, credit: 'Test tone.' } } },
    strips: { sound: { track: 1, src: sha, start: 0, in: 0, out: SECONDS * FLICKS, rate: 1 } },
  };
  const peer = { pid: 3002, start: 3_000 };
  const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
  const calls = [{ call: 'deep show', peer, doc: DOC, document }, { call: 'export', doc: DOC, out, video: { codec: 'h264' }, audio: { codec: 'aac' } }];
  return { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
}

export type Exported = { wall: number; receipt: Obj };
export function exportFilm({ bin, cwd }: { bin: string; cwd: string }, side: string): Exported {
  const dir = tempDir('film');
  const evidence = join(dir, 'evidence');
  mkdirSync(evidence);
  const out = join(dir, 'film.mp4');
  try {
    const sc = scenario(evidence, out);
    const r = spawnSync(bin, ['run'], { cwd, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' }); // deadline: one 10 s 1080p60 export
    if (r.error || r.status !== 0) throw Error(`BLOCKED: ${side}'s deep-show run exited ${r.status ?? r.error?.message}: ${(r.stderr ?? '').slice(-1500)}`);
    let answer: Obj;
    try { answer = JSON.parse((r.stdout ?? '').trim().split('\n')[0] ?? '') as Obj; } catch { throw Error(`BLOCKED: ${side}'s deep-show run answered no JSON: ${(r.stdout ?? '').slice(0, 800)}`); }
    const reply = answer['replies']?.[1] as Obj | undefined;
    if (reply?.['outcome'] !== 'exported') throw Error(`BLOCKED: ${side}'s 10 s 1080p60 film wasn't delivered: ${JSON.stringify(answer).slice(0, 2000)}`);
    const wall = reply['receipt']?.['timing']?.['wall'];
    if (typeof wall !== 'number' || !Number.isFinite(wall) || wall <= 0) throw Error(`BLOCKED: ${side}'s receipt has no timing.wall in seconds: ${JSON.stringify(reply['receipt']?.['timing'] ?? null)}`);
    if (!existsSync(out)) throw Error(`BLOCKED: ${side}'s export answered exported and wrote no ${out}`);
    return { wall, receipt: reply['receipt'] as Obj };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
