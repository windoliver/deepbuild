import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';
import { budgetsText } from '../scripts/budget-tasks.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TASK = 'atlas-index-names';
const BIN = 'deep-canvas-render';
const RUNS = 5;
const N = 65_536;
const ATLAS = 'a'.repeat(64);
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const names = Array.from({ length: N }, (_, k) => `t${String(k).padStart(5, '0')}`);
const index = Buffer.from(`${JSON.stringify({ ...Object.fromEntries(names.map((n, k) => [n, k])), atlas: ATLAS })}\n`);
const sha = createHash('sha256').update(index).digest('hex');
const numbers = () => {
  const b = Buffer.alloc(2 * N);
  names.forEach((_, k) => b.writeUInt16LE(k, 2 * k));
  return { dtype: 'u16', len: N, data: b.toString('base64') };
};

function doc(tile) {
  const set = { id: 'tiles', kind: 'marks@1', name: 'tiles', order: 'a1', params: { mark: 'image', n: N, atlas: { asset: ATLAS, index: sha, cell: [1, 1], padding: 0 }, grid: { shape: 'square', cell: [1, 1], size: [256, 256] }, columns: { tile } } };
  return { format: 1, id: TASK, profile: 'figure', title: TASK, description: 'The #2387 budget fixture.', size: [256, 256], items: { tiles: set } };
}

function checkMs(store, tile) {
  const t0 = process.hrtime.bigint();
  const out = spawnSync(join(root, 'target', 'release', BIN), ['check'], { input: `${JSON.stringify({ doc: doc(tile), store })}\n`, encoding: 'utf8', maxBuffer: 1 << 28 });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  if (out.status !== 0 || !out.stdout.includes('"ok"')) throw Error(`${BIN} check exited ${out.status}: ${(out.stdout || out.stderr).slice(0, 1500)}`);
  return ms;
}

function once(store) {
  const loadStart = loadavg()[0], mark = idleMark();
  const plain = median([0, 1, 2].map(() => checkMs(store, numbers())));
  const named = median([0, 1, 2].map(() => checkMs(store, { dtype: 'str', len: N, data: names })));
  return { numbers_ms: plain, names_ms: named, resolve_ms: named - plain, loadStart, loadEnd: loadavg()[0], idle: idleSince(mark) };
}

function measure() {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-marks-render', '--bin', BIN], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  if (built.status !== 0) throw Error(`cargo build --release -p deep-marks-render --bin ${BIN} exited ${built.status}`);
  const toolchain = spawnSync('rustc', ['-V'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const store = mkdtempSync(join(tmpdir(), 'deep-2387-names-'));
  try {
    writeFileSync(join(store, sha), index);
    once(store);
    const runs = Array.from({ length: RUNS }, () => once(store));
    console.log(JSON.stringify({ task: TASK, fingerprint: { ...fingerprint(), build: { profile: 'release', toolchain } }, runs }));
  } finally {
    rmSync(store, { recursive: true, force: true });
  }
}

function judge(current) {
  const profile = current?.fingerprint?.build?.profile ?? null;
  if (profile !== 'release') return { task: TASK, status: 'INVALID', profile, targets: {}, reason: 'only a release build is timed' };
  const { targets } = JSON.parse(budgetsText(join(root, 'benchmarks', 'budgets.json'))).tasks.find((t) => t.id === TASK);
  const runs = current.runs ?? [];
  const judged = judgeLimit({ limit: targets.resolve_ms, runs: runs.map((r) => r.resolve_ms), fingerprint: current.fingerprint, loads: runs.map((r) => ({ start: r.loadStart, end: r.loadEnd })), idle: runs.map((r) => r.idle) });
  return { task: TASK, status: judged.status, profile, targets: { resolve_ms: judged }, ...(judged.reason ? { reason: `resolve_ms: ${judged.reason}` } : {}) };
}

if (process.argv[2] === 'judge') {
  try { console.log(JSON.stringify(judge(JSON.parse(readFileSync(0, 'utf8'))?.current))); }
  catch (error) { console.log(JSON.stringify({ task: TASK, status: 'BLOCKED', targets: {}, reason: `invalid judge input: ${error.message}` })); }
} else {
  measure();
}
