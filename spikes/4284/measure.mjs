import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { checks, EVERY, FIXTURES, fnv, measure, metres, operator, stateRun, timedRun, wordsOf } from './gpu.mjs';

const HERE = new URL('.', import.meta.url).pathname;
const REPO = join(HERE, '../..');
const RAW = join(REPO, 'docs/spikes/4284/raw');
const PROBE = join(HERE, 'target/release/spike-4284');
const WASM = join(HERE, 'target/wasm32-unknown-unknown/release/spike_4284_fixed.wasm');
const GPU_BIN = process.env.DEEP_GPU_BIN ?? join(REPO, 'target/release/deep-gpu');
const CORES = cpus().length;
const STEPS = 600;
const WORLDS = { cart_pole: 'cart', figure_30: 'figure', boxes_800: 'boxes' };
const KIT = { free_fall: 'free_fall', projectile: 'projectile_range', bounce: 'bounce_max', slide: 'slide_geometric' };
const ONE_THREAD_COPIES = { cart_pole: 900, figure_30: 90, boxes_800: 8 };
const EVERY_CORE_COPIES = { cart_pole: 5400, figure_30: 720, boxes_800: 72 };
const BATCH_COPIES = { cart_pole: 36, figure_30: 36, boxes_800: 18 };
const GPU_COPIES = [64, 1024, 4096];
const GPU_SECONDS = 10;
const GPU_STEPS = GPU_SECONDS * 120;
const STATE_COPIES = 64;

const load = () => Number(loadavg()[0].toFixed(2));
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).trim();

function read(fn, machine = 'reference') {
  const start = load();
  const value = fn();
  return { ...value, machine, load: { start, end: load() } };
}

function probe(...args) {
  return JSON.parse(sh(PROBE, args.map(String)));
}

function machine() {
  const gpu = /Chipset Model:\s*(.+)/.exec(sh('system_profiler', ['SPDisplaysDataType']))?.[1] ?? null;
  return {
    main: sh('git', ['-C', REPO, 'merge-base', 'HEAD', 'origin/main']),
    reference: { model: sh('sysctl', ['-n', 'hw.model']), chip: sh('sysctl', ['-n', 'machdep.cpu.brand_string']), cores: CORES, gpu },
    shapes: Object.fromEntries(Object.entries(WORLDS).map(([name, world]) => [name, probe('cpu', world, 'backend', 1, 1, STEPS).shape])),
  };
}

function throughput() {
  const rows = [];
  for (const [name, world] of Object.entries(WORLDS)) for (const way of ['backend', 'wrapper', 'replica']) for (const threads of [1, CORES]) {
    const copies = threads === 1 ? ONE_THREAD_COPIES[name] : EVERY_CORE_COPIES[name];
    const row = read(() => {
      const r = probe('cpu', world, way, threads, copies, STEPS);
      return { world: name, way, threads, copies, steps: copies * STEPS, seconds: r.wall_s };
    });
    rows.push(row);
    console.error(`throughput ${name} ${way} ${threads}: ${Math.round(row.steps / row.seconds)} steps/s`);
  }
  return rows;
}

function parts() {
  const rows = [];
  for (const [name, world] of Object.entries(WORLDS)) for (const way of ['wrapper', 'replica']) {
    const copies = ONE_THREAD_COPIES[name];
    const row = read(() => {
      const r = probe('cpu', world, `${way}_parts`, 1, copies, STEPS);
      const us = r.parts_us;
      const ns = (v) => Math.round(v * 1000);
      return {
        world: name, way, copies, steps: copies * STEPS, whole_ns: ns(r.whole_step_us),
        parts_ns: { backend_step: ns(us.backend + us.wrapper), occurrences: ns(us.occurrences), hash: ns(us.hash), ring: ns(us.ring), logic: ns(us.logic) },
        backend_step_split_ns: { rapier: ns(us.backend), wrapper_around: ns(us.wrapper) },
        start_ns: ns(us.start),
      };
    });
    rows.push(row);
    console.error(`parts ${name} ${way}: whole ${row.whole_ns} ns ${JSON.stringify(row.parts_ns)} start ${row.start_ns}`);
  }
  return rows;
}

const gridOf = (reply) => reply.hashes.map((c) => c.hashes);

export function batchCheck({ checkpoints, batch, alone }) {
  for (let i = 0; i < checkpoints.length; i++) for (let c = 0; c < batch.length; c++) {
    if (batch[c][i] !== alone[c][i]) return `copy ${c} differs from itself stepped alone at step ${checkpoints[i]}`;
  }
  return null;
}

function copies() {
  const alone = {};
  const batches = Object.entries(WORLDS).map(([name, world]) => read(() => {
    const n = BATCH_COPIES[name];
    const batch = probe('cpu', world, 'wrapper', CORES, n, STEPS);
    alone[name] = Array.from({ length: n }, (_, c) => probe('cpu', world, 'wrapper', 1, 1, STEPS, `at=${c}`).hashes[0].hashes);
    const checkpoints = batch.hashes[0].at;
    const entry = { world: name, threads: CORES, copies: n, checkpoints, batch: gridOf(batch), alone: alone[name] };
    entry.check = batchCheck(entry);
    console.error(`copies ${name}: ${entry.check ?? 'every copy equals itself alone'}`);
    return entry;
  }));
  const planted = read(() => {
    const n = BATCH_COPIES.cart_pole;
    const batch = probe('cpu', 'cart', 'wrapper', CORES, n, STEPS, 'shared');
    const entry = { world: 'cart_pole', threads: CORES, copies: n, shares: 'one_buffer', checkpoints: batch.hashes[0].at, batch: gridOf(batch), alone: alone.cart_pole };
    entry.failure = batchCheck(entry);
    console.error(`planted: ${entry.failure}`);
    return entry;
  });
  return { batches, planted };
}

function wasmRun() {
  const instance = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(WASM)), {});
  const { checkpoints, kept, copy_zero_after: zeroAfter, memory } = instance.exports;
  return (fixture, copies) => {
    const n = checkpoints(fixture, copies, STEPS, EVERY);
    const hashes = Array.from(new BigUint64Array(memory.buffer, kept(), n), (h) => h.toString(16).padStart(16, '0'));
    const series = Array.from({ length: STEPS + 1 }, (_, k) => {
      const at = zeroAfter(fixture, k);
      const s = new Int32Array(memory.buffer, at, 4);
      return [s[0] / 64e6, s[1] / 64e6];
    });
    return { hashes, series };
  };
}

function gpuHashes(rows) {
  const kept = rows.filter((r) => r.step > 0 && r.step % EVERY === 0 && r.step <= STEPS && r.bytes);
  return { steps: kept.map((r) => r.step), hashes: kept.map((r) => fnv(r.bytes)) };
}

function gpuSeries(rows, kind) {
  const byStep = new Map(rows.filter((r) => r.bytes && r.step !== null).map((r) => [r.step, r.bytes]));
  return Array.from({ length: STEPS + 1 }, (_, k) => {
    const bytes = byStep.get(k);
    if (!bytes) return [NaN, NaN];
    return metres(wordsOf(bytes, kind).slice(0, 2), kind);
  });
}

function gpuRow(fixture, kind, machine) {
  const check = checks(GPU_BIN, mkdtempSync(join(tmpdir(), 'spike-4284-check-')), operator(fixture, kind, STATE_COPIES));
  const row = read(() => {
    const runs = (kind === 'float' ? [0, 1] : [0]).map(() => stateRun(GPU_BIN, fixture, kind, STATE_COPIES, STEPS));
    const kept = runs.map((rows) => gpuHashes(rows, kind));
    return {
      fixture, steps: kind, on: 'gpu', measured_m: measure(fixture, gpuSeries(runs[0], kind)), hashes: kept.map((k) => k.hashes.join('.')),
      checkpoints: kept[0].steps, class: check.class, declared_exact: check.declared_exact, copies: STATE_COPIES,
    };
  }, machine);
  return { check, row };
}

function second() {
  const first = (text, pattern) => pattern.exec(text)?.[1]?.trim() ?? null;
  const machine = {
    model: readFileSync('/sys/devices/virtual/dmi/id/product_name', 'utf8').trim(),
    chip: first(readFileSync('/proc/cpuinfo', 'utf8'), /model name\s*:\s*(.+)/),
    cores: CORES,
    gpu: sh('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader', '-i', process.env.CUDA_VISIBLE_DEVICES?.split(',')[0] ?? '0']),
    driver: sh('nvidia-smi', ['--query-gpu=driver_version', '--format=csv,noheader', '-i', process.env.CUDA_VISIBLE_DEVICES?.split(',')[0] ?? '0']),
    os: first(readFileSync('/etc/os-release', 'utf8'), /PRETTY_NAME="([^"]+)"/),
  };
  const rows = [];
  for (const fixture of FIXTURES) for (const kind of ['float', 'integer']) {
    const { row } = gpuRow(fixture, kind, 'second');
    rows.push(row);
    console.error(`second ${fixture} ${kind}: ${row.measured_m.toFixed(4)} m ${row.class} ${row.hashes.map((h) => h.slice(-16)).join('|')}`);
  }
  return { machine, fixtures: rows };
}

function fixtures() {
  const wasm = wasmRun();
  const out = [];
  const classes = {};
  for (const [f, fixture] of FIXTURES.entries()) {
    for (const kind of ['float', 'integer']) {
      const { check, row } = gpuRow(fixture, kind, 'reference');
      classes[`${fixture}/${kind}`] = check;
      out.push(row);
      if (kind === 'integer') {
        const native = probe('fixed', f, 'int', 1, STATE_COPIES, STEPS);
        out.push(read(() => ({
          fixture, steps: kind, on: 'cpu_native', measured_m: measure(fixture, [native.start, ...native.series]), hashes: [native.hashes.join('.')],
          checkpoints: native.hashes.map((_, i) => (i + 1) * EVERY), class: check.class, class_of: 'the integer operator the determinism check computes', copies: STATE_COPIES,
        })));
        const w = wasm(f, STATE_COPIES);
        out.push(read(() => ({
          fixture, steps: kind, on: 'cpu_wasm32', measured_m: measure(fixture, w.series), hashes: [w.hashes.join('.')],
          checkpoints: w.hashes.map((_, i) => (i + 1) * EVERY), class: check.class, class_of: 'the integer operator the determinism check computes', copies: STATE_COPIES,
        })));
      }
      console.error(`fixture ${fixture} ${kind}: ${out.filter((r) => r.fixture === fixture && r.steps === kind).map((r) => `${r.on} ${r.measured_m?.toFixed(4)} m ${r.class} ${r.hashes.map((h) => h.slice(0, 16)).join('|')}`).join('; ')}`);
    }
  }
  return { fixtures: out, checks: classes };
}

function gpuBatches() {
  const cores = {};
  for (const [fixture, kit] of Object.entries(KIT)) for (const copies of GPU_COPIES) {
    cores[`${fixture}/${copies}`] = read(() => {
      const r = probe('cpu', kit, 'wrapper', CORES, copies, GPU_STEPS);
      return { world: kit, way: 'wrapper', threads: CORES, steps: copies * GPU_STEPS, seconds: r.wall_s };
    });
    console.error(`cores ${fixture} ${copies}: ${Math.round(cores[`${fixture}/${copies}`].steps / cores[`${fixture}/${copies}`].seconds)} steps/s`);
  }
  const rows = [];
  for (const fixture of FIXTURES) for (const kind of ['float', 'integer']) for (const copies of GPU_COPIES) {
    const row = read(() => {
      const gpu = timedRun(GPU_BIN, fixture, kind, copies, GPU_SECONDS);
      const c = cores[`${fixture}/${copies}`];
      return { fixture, steps: kind, copies, gpu, cores: { steps: c.steps, seconds: c.seconds, world: c.world, way: c.way, threads: c.threads, load: c.load } };
    });
    rows.push(row);
    console.error(`gpu ${fixture} ${kind} ${copies}: gpu ${Math.round(row.gpu.steps / row.gpu.seconds)} vs cores ${Math.round(row.cores.steps / row.cores.seconds)} steps/s`);
  }
  return rows;
}

const SECTIONS = { machine, throughput, parts, copies, fixtures, gpu_batches: gpuBatches, second };

if (process.argv[1] === new URL(import.meta.url).pathname) {
  mkdirSync(RAW, { recursive: true });
  for (const name of process.argv.slice(2)) {
    if (!SECTIONS[name]) throw Error(`no section ${name}: ${Object.keys(SECTIONS).join(', ')}`);
    const path = join(RAW, `${name}.json`);
    if (existsSync(path) && !process.env.AGAIN) { console.error(`${name}: kept from ${path}`); continue; }
    const value = SECTIONS[name]();
    writeFileSync(path, `${JSON.stringify(value, null, 1)}\n`);
    console.error(`${name}: written`);
  }
}
