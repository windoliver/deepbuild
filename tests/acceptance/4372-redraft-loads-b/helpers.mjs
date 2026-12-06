import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { idleMark, idleSince, parsePeakRss } from '../../../scripts/benchmark.mjs';

export const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const TARGET = process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target');
export const CANVAS = join(TARGET, 'release', 'deep-canvas');

export function buildReleaseCanvas() {
  // deadline: a release build of one crate finishes well inside twenty minutes
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-canvas', '--bin', 'deep-canvas'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], timeout: 1_200_000 });
  if (built.status !== 0) throw Error(`the release deep-canvas didn't build (exit ${built.status})`);
}

const id = (n) => `item.${String(n).padStart(5, '0')}`;

function item(n, name) {
  const layer = n < 5000 ? 'one' : 'two';
  return { id: id(n), kind: 'group@1', name, order: `a${String(n).padStart(5, '0')}`, layer, params: {} };
}

function documentOf(items) {
  return {
    format: 1, profile: 'film', title: 'Heavy', description: 'Ten thousand items in two writer layers.',
    size: [64, 64], transport: { frame_rate: [30, 1], span: '10s' },
    layers: { one: { writer: 'agent:thread-one', title: 'One', order: 'a0' }, two: { writer: 'agent:thread-two', title: 'Two', order: 'a1' } },
    items: Object.fromEntries(items.map((entry) => [entry.id, entry])),
  };
}

export function tenThousandItemMergeLine() {
  const names = Array.from({ length: 10_000 }, (_, n) => `Item ${n}`);
  const base = documentOf(names.map((name, n) => item(n, name)));
  const a = documentOf(names.map((name, n) => item(n, n < 200 ? `${name} from one` : name)));
  const b = documentOf(names.map((name, n) => item(n, n >= 9800 ? `${name} from two` : name)));
  return JSON.stringify({ base, a, b, include: ['timing'] });
}

export function mergeOnceAfterWarmUp(line) {
  const start = loadavg()[0];
  const mark = idleMark();
  // deadline: two 10,000-item merges answer in seconds; a minute means the binary hangs
  const run = spawnSync(CANVAS, ['merge'], { input: `${line}\n${line}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 60_000 });
  const idle = idleSince(mark);
  const end = loadavg()[0];
  if (run.status !== 0) throw Error(`deep-canvas merge exited ${run.status}: ${run.stderr}`);
  const answers = run.stdout.trim().split('\n').map((text) => JSON.parse(text));
  if (answers.length !== 2) throw Error(`two merge lines gave ${answers.length} answers`);
  const measured = answers[1];
  return { measured, mergeMs: measured.timing?.merge_ms, load: { start, end }, idle };
}

export const SHOW = join(TARGET, 'release', 'deep-show');
const DOC = '01JB4372H00000000000000001';
const SESSION = 'sess-one';

export function buildReleaseShow() {
  // deadline: a release build of deep-show finishes well inside forty minutes
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], timeout: 2_400_000 });
  if (built.status !== 0) throw Error(`the release deep-show didn't build (exit ${built.status})`);
}

const patchId = (n) => `01JB4372P${String(n).padStart(17, '0')}`;
const undoId = (n) => `01JB4372U${String(n).padStart(17, '0')}`;

export function valuePatchesAndUndos() {
  const patches = Array.from({ length: 200 }, (_, k) => ({
    call: 'deep_show', session: SESSION, doc: DOC, include: ['timing'],
    patch: { patch: patchId(k), doc: DOC, base: k, reason: 'a value patch', ops: [{ op: 'set', id: id(k), path: `items/${id(k)}/name`, value: `Patched ${k}` }] },
  }));
  const undos = Array.from({ length: 200 }, (_, k) => ({
    call: 'deep_show', session: SESSION, doc: DOC, include: ['timing'], undo: { patch: undoId(k), of: patchId(199 - k) },
  }));
  return [...patches, ...undos];
}

export const framesCall = (count) => ({ call: 'frames', doc: DOC, count });

function scenario(calls) {
  const names = Array.from({ length: 10_000 }, (_, n) => item(n, `Item ${n}`));
  return {
    sessions: { [SESSION]: { thread: 'thread-one', name: 'One', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, 64, 64] } },
    docs: { [DOC]: { panel: 'main', document: documentOf(names) } },
    calls,
  };
}

const TIMED = process.platform === 'darwin' ? ['-l'] : ['-f', 'peak_rss_kb=%M'];

export function runShow(calls) {
  const start = loadavg()[0];
  const mark = idleMark();
  // deadline: four hundred patches on 10,000 items answer in well under ten minutes
  const run = spawnSync('/usr/bin/time', [...TIMED, SHOW, 'run'], { input: `${JSON.stringify(scenario(calls))}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 });
  const idle = idleSince(mark);
  const end = loadavg()[0];
  if (run.status !== 0) throw Error(`deep-show run exited ${run.status}: ${run.stderr.slice(-2000)}`);
  return { replies: JSON.parse(run.stdout).replies, peakRss: parsePeakRss(run.stderr, process.platform), load: { start, end }, idle };
}

export function p95(values) {
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.ceil(0.95 * sorted.length) - 1];
}
