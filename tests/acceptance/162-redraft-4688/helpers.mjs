import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, judgeLimit, measureOnce, references } from '../../../scripts/benchmark.mjs';

export const ID = '#162.30ea626f';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const DEEP_SHOW = join(REPO, 'target', 'release', 'deep-show');
export const IMPORT_TOOL = join(REPO, 'packages/jobs/import/tool/lottie.mjs');
export const RUNS = 5;
export const SEC = 705_600_000;

const CORES = os.cpus().length;
export const PLANTED_LOAD = 4 * Math.max(1, CORES);
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

export function scratch(t, prefix) {
  const dir = mkdtempSync(join(os.tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function measured(command, timeoutMs) {
  const run = measureOnce(command, REPO, false, timeoutMs, false); // deadline: the caller's bound for one run, which measureOnce stops with its process group
  if (run.status !== 0) throw Error(`BLOCKED: ${command.join(' ')} exited ${run.status}: ${String(run.output).slice(-2000)}`);
  if (run.loadStart !== PLANTED_LOAD || run.loadEnd !== PLANTED_LOAD) {
    throw Error(`BLOCKED: the planted one-minute load ${PLANTED_LOAD} didn't reach the reading (start ${run.loadStart}, end ${run.loadEnd}), so a judge that reads the load can't be told apart`);
  }
  return run;
}

export function unfit(machine) {
  const why = [];
  const hardware = ['model', 'chip', 'memoryBytes'];
  if (!references.some((reference) => hardware.every((key) => machine?.[key] === reference[key]))) {
    why.push(`${hardware.map((key) => `${key} ${JSON.stringify(machine?.[key] ?? null)}`).join(', ')} is no reference Mac (${references.map(({ name }) => name).join(', ')})`);
  }
  if (machine?.power !== 'ac') why.push(`power is ${JSON.stringify(machine?.power ?? null)}, not mains`);
  if (machine?.lowPowerMode !== false) why.push(`Low Power Mode is ${JSON.stringify(machine?.lowPowerMode ?? null)}, not off`);
  if (machine?.thermalState !== 'nominal') why.push(`thermal state is ${JSON.stringify(machine?.thermalState ?? null)}, not nominal`);
  if (!machine?.macosBuild) why.push('the macOS build is missing');
  return why;
}

export function show(label, rows) {
  for (const [k, row] of rows.entries()) console.log(`${ID} ${label} run ${k + 1}: ${JSON.stringify(row)}`);
}

export function decide(t, limits, rows) {
  const machine = fingerprint();
  const idle = rows.map((row) => row.idle);
  const loads = rows.map((row) => row.loads);
  const verdicts = limits.map(({ name, limit, metric }) => ({ name, limit, ...judgeLimit({ limit, runs: rows.map((row) => row[metric]), fingerprint: machine, loads, idle }) }));
  console.log(`${ID} machine: ${JSON.stringify(machine)}; cores ${CORES}; planted one-minute load ${PLANTED_LOAD}`);
  for (const verdict of verdicts) console.log(`${ID} ${verdict.name}: ${JSON.stringify(verdict)}`);
  const blocked = verdicts.find((verdict) => verdict.status === 'BLOCKED');
  if (blocked) throw Error(`BLOCKED: ${blocked.name}: ${blocked.reason}`);
  const off = unfit(machine);
  if (off.length) {
    t.skip(`INCONCLUSIVE: off a fit reference Mac: ${off.join('; ')}; idle ${JSON.stringify(idle)}`);
    return;
  }
  const loaded = idle.flatMap((cores, k) => (Number.isFinite(cores) && cores >= 1000 ? [] : [`run ${k + 1} idle ${JSON.stringify(cores)}`]));
  if (loaded.length) {
    t.skip(`INCONCLUSIVE: a run left under one core idle, or its idle cores weren't read: ${loaded.join('; ')}`);
    return;
  }
  for (const verdict of verdicts) {
    assert.notEqual(verdict.status, 'INCONCLUSIVE', `FAIL: ${verdict.name}: the judge read INCONCLUSIVE on a fit reference Mac although every run left a core or more idle (idle ${JSON.stringify(idle)}, loads ${JSON.stringify(loads)}): ${verdict.reason}`);
  }
  for (const verdict of verdicts) {
    assert.equal(verdict.status, 'PASS', `FAIL: ${verdict.name} is over ${verdict.limit}: runs ${JSON.stringify(verdict.runs)}: ${verdict.reason ?? ''}`);
  }
}

export function exportScenario(dir, n) {
  const frame = SEC / 30;
  const items = { cam: { id: 'cam', kind: 'camera@1', name: 'cam', order: 'a0', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } } };
  const channels = {};
  for (let i = 0; i < 200; i++) {
    const id = `r${String(i).padStart(3, '0')}`;
    items[id] = { id, kind: 'rect@1', name: `Rect ${i}`, order: `b${String(i).padStart(3, '0')}`, params: { box: [0, 0, 12, 12], paint: { fill: { role: i % 2 ? 'accent' : 'ink' } } }, at: { pos: [16 * (i % 20), 18 * Math.floor(i / 20), 0] } };
    const keys = {};
    for (let k = 0; k < 10; k++) keys[`k${k}`] = { t: Math.round(k * 0.4 * SEC), value: 16 * (i % 20) + (k % 2 ? 6 : 0), interp: { bezier: { x1: 0.4, y1: 0, x2: 0.2, y2: 1 } } };
    channels[`x${i}`] = { target: `items/${id}/at/pos/0`, type: 'f32', keys };
  }
  const document = { format: 1, id: 'title-162', profile: 'film', title: 'Lottie export budget', description: 'A 200-item title with 2,000 keys.', size: [320, 180], camera: 'cam', transport: { span: 120 * frame, frame_rate: [30, 1] }, items, channels };
  const out = join(dir, `title-${n}.json`);
  const peer = { pid: 3002, start: 3_000 };
  const processes = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
  const DOC = '01JB96D0000000000000000162';
  const calls = [{ call: 'deep show', peer, doc: DOC, document }, { call: 'export', doc: DOC, out, video: { codec: 'lottie' }, lottie: { container: 'json', images: 'embed' } }];
  const evidence = mkdtempSync(join(dir, `evidence-${n}-`));
  const scenario = { evidence, sessions: {}, processes, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
  const input = join(dir, `scenario-${n}.json`);
  writeFileSync(input, `${JSON.stringify(scenario)}\n`);
  return { input, out };
}

export function buildRelease() {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout: 3_600_000 }); // deadline: a cold release build of deep-show and the canvas crates
  if (built.error || built.status !== 0 || !existsSync(DEEP_SHOW)) throw Error(`BLOCKED: cargo build --locked --release -p deep-show --bin deep-show failed (${built.error?.message ?? `exit ${built.status}`}): ${String(built.stderr ?? '').slice(-2000)}`);
}

export function exportOnce(dir, n) {
  const { input, out } = exportScenario(dir, n);
  const run = measured(['/bin/sh', '-c', 'exec "$0" run < "$1"', DEEP_SHOW, input], 300_000); // deadline: one release deep-show export of the title with its 20-frame fidelity check
  const line = run.stdout.trim().split('\n').filter((l) => l.startsWith('{')).pop();
  let answer;
  try { answer = JSON.parse(line ?? ''); } catch { throw Error(`BLOCKED: deep-show printed no answer: ${run.output.slice(-2000)}`); }
  const reply = answer.replies?.[1];
  if (reply?.outcome !== 'exported') throw Error(`BLOCKED: the Lottie export wasn't delivered: ${JSON.stringify(reply ?? answer).slice(0, 2000)}`);
  const wall = reply.receipt?.timing?.wall;
  if (!Number.isFinite(wall) || wall < 0) throw Error(`BLOCKED: the receipt holds no timing.wall: ${JSON.stringify(reply.receipt).slice(0, 2000)}`);
  if (!existsSync(out)) throw Error(`BLOCKED: the export reads exported but ${out} is missing`);
  const written = JSON.parse(readFileSync(out, 'utf8'));
  if (!Array.isArray(written.layers) || !written.layers.length) throw Error(`BLOCKED: the written Lottie file holds no layers: ${JSON.stringify(written).slice(0, 600)}`);
  return { wallMs: wall * 1000, elapsedMs: run.elapsedMs, idle: run.idle, loads: { start: run.loadStart, end: run.loadEnd }, peakBytes: run.peakBytes, warnings: reply.receipt.warnings?.length ?? null };
}

export const MIB = 1_048_576;
const COLORS = [[0.11, 0.11, 0.13, 1], [0.1, 0.64, 0.78, 1], [0.93, 0.42, 0.2, 1], [0.35, 0.75, 0.38, 1]];

function layer(i) {
  const keys = [];
  for (let k = 0; k < 60; k++) {
    const s = [10 + ((i * 7 + k * 13) % 300), 10 + ((i * 11 + k * 17) % 160)];
    keys.push(k === 59 ? { t: 2 * k, s } : { t: 2 * k, s, to: [3, -2], ti: [-3, -2], o: { x: 0.42, y: 0 }, i: { x: 0.58, y: 1 } });
  }
  return {
    ty: 4, nm: `dot ${i}`, ind: i + 1, ip: 0, op: 120, st: 0,
    ks: { a: { a: 0, k: [0, 0] }, p: { a: 1, k: keys }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
    shapes: [
      { ty: 'rc', nm: 'square', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [8, 8] }, r: { a: 0, k: 2 } },
      { ty: 'fl', nm: 'fill', c: { a: 0, k: COLORS[i % COLORS.length] }, o: { a: 0, k: 100 }, r: 1 },
    ],
  };
}

export function lottieFile() {
  const file = { v: '5.7.0', nm: 'Dots', fr: 30, ip: 0, op: 120, w: 320, h: 180, layers: [] };
  let text = JSON.stringify(file);
  while (Buffer.byteLength(text) < MIB) {
    file.layers.push(layer(file.layers.length));
    text = JSON.stringify(file);
  }
  return { text, layers: file.layers.length };
}

export function importRequest(dir) {
  const { text, layers } = lottieFile();
  const request = join(dir, 'request.json');
  writeFileSync(request, JSON.stringify({ params: { from: 'lottie', look: 'generated' }, inputs: { file: Buffer.from(text).toString('base64') } }));
  return { request, bytes: Buffer.byteLength(text), layers };
}

export function importOnce(request, layers) {
  const answerFile = join(dirname(request), 'answer.json');
  const run = measured(['/bin/sh', '-c', 'exec "$0" "$1" < "$2" > "$3"', process.execPath, IMPORT_TOOL, request, answerFile],
    // deadline: one import of a 1 MB Lottie file, whose budget is 2 s
    120_000);
  const answer = existsSync(answerFile) ? readFileSync(answerFile, 'utf8') : '';
  let outputs;
  try { outputs = JSON.parse(answer.trim().split('\n').pop() ?? '').outputs; } catch { throw Error(`BLOCKED: the import tool printed no answer: ${answer.slice(-1000)}${run.output.slice(-1000)}`); }
  let document;
  try { document = JSON.parse(Buffer.from(String(outputs?.document ?? ''), 'base64').toString('utf8')); } catch { throw Error(`BLOCKED: the import wrote no document: ${answer.slice(0, 2000)}`); }
  const items = Object.keys(document?.items ?? {}).length;
  if (items < layers) throw Error(`BLOCKED: the imported document holds ${items} items for ${layers} layers`);
  return { elapsedMs: run.elapsedMs, peakBytes: run.peakBytes, idle: run.idle, loads: { start: run.loadStart, end: run.loadEnd }, items };
}
