import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint } from '../scripts/benchmark.mjs';

const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10'];
const THREADS = { one_instance: 1, worker_buffers: 4 };
const MIN_STEPS = 300;
const AGENTS = 8000;
const BLOCKS = 8;

const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const spread = (x) => object(x) && finite(x.p50) && finite(x.p95) && x.p50 >= 0 && x.p50 <= x.p95;

function timed(form, threads, synced) {
  if (!object(form) || form.threads !== threads) return false;
  if (!Number.isInteger(form.steps) || form.steps < MIN_STEPS) return false;
  if (!spread(form.wall_ms) || !(form.wall_ms.p50 > 0)) return false;
  return !synced || spread(form.sync_ms);
}

function rested(record) {
  const { host, load_1m: load } = record;
  if (!object(host) || !object(load)) return false;
  const reference = REFERENCE_MACS.includes(host.model) && host.power === 'ac' && host.low_power_mode === false && host.thermal === 'nominal';
  const cores = host.cores;
  return reference && Number.isInteger(cores) && cores > 0 && [load.start, load.end].every((l) => finite(l) && l >= 0 && l <= cores);
}

export function verdict(record) {
  if (!object(record) || !rested(record) || !object(record.fixture) || !object(record.forms)) return 'one_instance';
  if (record.fixture.agents !== AGENTS || record.fixture.blocks !== BLOCKS) return 'one_instance';
  const { one_instance: one, worker_buffers: workers } = record.forms;
  if (!timed(one, THREADS.one_instance, false) || !timed(workers, THREADS.worker_buffers, true)) return 'one_instance';
  const half = workers.wall_ms.p50 <= 0.5 * one.wall_ms.p50 && workers.wall_ms.p95 <= 0.5 * one.wall_ms.p95;
  return half && workers.sync_ms.p95 < 0.2 ? 'worker_buffers' : 'one_instance';
}

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
};
const ms = (values) => ({ p50: percentile(values, 0.5) / 1e6, p95: percentile(values, 0.95) / 1e6 });

function fixturePiece(root) {
  const wat = join(root, 'tests', 'acceptance', '212', 'fixtures', 'steer.wat');
  const held = JSON.parse(readFileSync(join(root, 'tests', 'acceptance', '212', 'programs.json'), 'utf8'))['steer'];
  const text = readFileSync(wat, 'utf8');
  if (held.wat_sha256 !== createHash('sha256').update(text).digest('hex')) throw Error('tests/acceptance/212/programs.json holds no bytes assembled from the fixture as it stands');
  const sha = createHash('sha256').update(Buffer.from(held.wasm_base64, 'base64')).digest('hex');
  const parallel = { blocks: BLOCKS, out: [{ at: 'npos_at', stride: 16000 }, { at: 'nvel_at', stride: 16000 }], scratch: [{ at: 'scratch_at', bytes: 8192 }], fuel: 1_000_000 };
  const crowd = { kind: 'logic@1', params: { program: sha, writes: { pos: { type: 'vec2', count: AGENTS } }, budget: { fuel: 2_000_000 }, parallel } };
  return { piece: { seed: 212, class: 'showpiece', assets: { [sha]: held.wasm_base64 }, items: { crowd } }, fixture: { path: relative(root, wat), sha256: createHash('sha256').update(text).digest('hex'), agents: AGENTS, blocks: BLOCKS } };
}

function stepsOf(bin, root, piece, form, steps, warmUp) {
  const line = JSON.stringify({ call: 'bake', piece, track: [], steps, threads: THREADS[form], arrays: [] });
  const ran = spawnSync(bin, ['--verdict', form], { cwd: root, input: `${line}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (ran.status !== 0) throw Error(`${bin} --verdict ${form} exited ${ran.status}: ${ran.stderr.slice(-800)}`);
  const reply = JSON.parse(ran.stdout.trim().split('\n')[0]);
  if (reply.ok !== true) throw Error(`the bake under ${form} failed: ${JSON.stringify(reply).slice(0, 800)}`);
  if (reply.traps.length) throw Error(`the bake under ${form} trapped: ${JSON.stringify(reply.traps).slice(0, 800)}`);
  const rows = reply.steps.filter((s) => s.step >= warmUp).map((s) => s.items.crowd);
  const hashes = reply.steps.map((s) => s.items.crowd.hash);
  return { rows, hashes };
}

function record(root, steps, warmUp) {
  execFileSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], { cwd: root, stdio: 'inherit' });
  const bin = join(root, 'target', 'release', 'deep-logic');
  const { piece, fixture } = fixturePiece(root);
  const loadStart = loadavg()[0];
  const one = stepsOf(bin, root, piece, 'one_instance', steps + warmUp, warmUp);
  const workers = stepsOf(bin, root, piece, 'worker_buffers', steps + warmUp, warmUp);
  const loadEnd = loadavg()[0];
  if (one.hashes.some((h, k) => h !== workers.hashes[k])) throw Error('the two forms ended a step in different bits; nothing stored');
  const machine = fingerprint();
  const out = {
    issue: 3975,
    date: new Date().toISOString(),
    base_commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    host: { model: machine.model, chip: machine.chip, os: process.platform === 'darwin' ? 'macOS' : process.platform, os_build: machine.macosBuild, power: machine.power, low_power_mode: machine.lowPowerMode, thermal: machine.thermalState, cores: availableParallelism() },
    load_1m: { start: loadStart, end: loadEnd },
    fixture,
    forms: {
      one_instance: { threads: 1, steps, wall_ms: ms(one.rows.map((r) => r.wall_ns)) },
      worker_buffers: { threads: 4, steps, wall_ms: ms(workers.rows.map((r) => r.wall_ns)), sync_ms: ms(workers.rows.map((r) => r.sync_ns)) },
    },
  };
  out.verdict = verdict(out);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const out = process.argv[2] ?? join(root, 'benchmarks', 'step-blocks.json');
  const made = record(root, Number(process.argv[3] ?? 600), 60);
  const line = (name) => {
    const f = made.forms[name];
    return `${name}: wall p50 ${f.wall_ms.p50.toFixed(3)} ms, p95 ${f.wall_ms.p95.toFixed(3)} ms${f.sync_ms ? `; sync p50 ${f.sync_ms.p50.toFixed(3)} ms, p95 ${f.sync_ms.p95.toFixed(3)} ms` : ''}`;
  };
  console.log([line('one_instance'), line('worker_buffers'), `load ${made.load_1m.start.toFixed(1)} to ${made.load_1m.end.toFixed(1)} on ${made.host.cores} cores`, `verdict: ${made.verdict}`].join('\n'));
  writeFileSync(out, `${JSON.stringify(made, null, 1)}\n`);
  console.log(`stored: ${relative(root, out)}`);
  if (!rested(made)) console.error('INCONCLUSIVE: the reading was taken off a reference Mac at rest, so its verdict is one_instance');
}
