import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { after, before } from 'node:test';

import { sharesOf } from '../4630/helpers.mjs';

export {
  ALWAYS_DRAWING_FLOOR, REAL_PIXELS, RUNS, frameBudgetCall, gpuLimitOf, requireReferenceMac, sharesOf, showpiece, useBuild, useOut,
} from '../4630/helpers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
export const DRAWER = 'gpu-neighbour';
const GPU_BUSY = 0.9;
const OUTSIDE_FLOOR = 0.55;
const RUN_SECONDS = 5;
const SAMPLE_MS = 1000;
const read = promisify(execFile);

export function inconclusive(reason) {
  assert.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function useDrawer() {
  const state = { dir: '', error: '' };
  before(() => {
    state.dir = mkdtempSync(join(tmpdir(), 'deep-4630-drawer-'));
    const built = spawnSync('clang', ['-fobjc-arc', '-O2', '-framework', 'Foundation', '-framework', 'Metal', join(HERE, 'neighbour.m'), '-o', join(state.dir, DRAWER)], { encoding: 'utf8' });
    if (built.status !== 0) state.error = `clang could not build neighbour.m: ${built.error?.message ?? built.stderr.slice(-2000)}`;
  });
  after(() => { if (state.dir) rmSync(state.dir, { recursive: true, force: true }); });
  return () => { assert.equal(state.error, '', 'the drawer builds'); return join(state.dir, DRAWER); };
}

export async function startDrawer(drawer, duty) {
  const child = spawn(drawer, [String(duty), '900'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const drawing = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 60_000);
    createInterface({ input: child.stdout }).once('line', (line) => { clearTimeout(timer); resolve(line === 'drawing'); });
    child.once('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!drawing) {
    child.kill('SIGTERM');
    assert.fail(`the drawer at duty ${duty} never drew: ${stderr.slice(-1500)}`);
  }
  return child;
}

export async function stopDrawer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await exited;
}

export function drawerAsChild(drawer) {
  return [drawer, '1', '900'];
}

async function gpuClients() {
  const { stdout } = await read('ioreg', ['-r', '-l', '-d', '2', '-w', '0', '-c', 'IOAccelerator'], { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, LC_ALL: 'C' } });
  const clients = new Map();
  let entry = {};
  for (const line of stdout.split('\n')) {
    const object = line.match(/\+-o .*<class [^,]+, id (0x[0-9a-f]+)/);
    if (object) entry = { id: object[1], ns: 0 };
    const creator = line.match(/"IOUserClientCreator" = "pid (\d+), ([^"]*)"/);
    if (creator && entry.id) clients.set(entry.id, Object.assign(entry, { pid: Number(creator[1]), command: creator[2] }));
    const usage = line.match(/"AppUsage" = \((.*)\)/);
    if (usage && entry.id) entry.ns = [...usage[1].matchAll(/"accumulatedGPUTime"=(\d+)/g)].reduce((sum, [, ns]) => sum + Number(ns), 0);
  }
  return { at: performance.now(), clients };
}

export async function runWatched(bin, out, call, { planted } = {}) {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const shown = `deep-gpu ${args.join(' ')}`;
  const samples = [await gpuClients()];
  const run = spawn(bin, args, { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  run.stdout.on('data', (d) => { stdout += d; });
  run.stderr.on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => run.once('close', (code, signal) => resolve({ code, signal })));
  run.stdin.end(`${JSON.stringify({ out, calls: [call] })}\n`);
  let running = true;
  const sampling = (async () => {
    while (running) {
      samples.push(await gpuClients());
      await new Promise((resolve) => setTimeout(resolve, SAMPLE_MS));
    }
  })();
  const { code, signal } = await exited;
  running = false;
  await sampling;
  samples.push(await gpuClients());
  assert.equal(code, 0, `${shown} exits 0 (${signal ?? code}); stdout: ${stdout.slice(0, 1500)}; stderr: ${stderr.slice(-2000)}`);
  const lines = stdout.split('\n').filter((l) => l !== '');
  assert.equal(lines.length, 1, `${shown}: one answer line`);
  const answer = JSON.parse(lines[0]);
  assert.equal(answer.ok, true, `${shown} accepts the scenario: ${lines[0].slice(0, 1500)}`);
  const reply = answer.replies[0];
  assert.equal(reply.code, undefined, `${shown}: the frame-budget run is answered, not refused: ${JSON.stringify(reply).slice(0, 1500)}`);
  return { reply, samples, pid: run.pid };
}

function usedBetween(a, b, picked) {
  let ns = 0;
  for (const [id, client] of b.clients) {
    if (!picked(client)) continue;
    ns += client.ns - (a.clients.get(id)?.ns ?? 0);
  }
  return ns / 1e9 / ((b.at - a.at) / 1000);
}

function shareOver(samples, picked) {
  return usedBetween(samples[0], samples.at(-1), picked);
}

function runLengthWindows(samples, ...present) {
  const live = samples.filter((s) => present.every((p) => [...s.clients.values()].some(p)));
  const windows = [];
  for (const [i, a] of live.entries()) {
    const b = live.find((s, k) => k > i && s.at - a.at >= RUN_SECONDS * 1000);
    if (!b) break;
    windows.push([a, b]);
  }
  return windows;
}

function lowestShare(windows, picked) {
  if (!windows.length) return null;
  return Number(Math.min(...windows.map(([a, b]) => usedBetween(a, b, picked))).toFixed(3));
}

export function ioregReadings(samples, runPid, isDrawer, outside) {
  const isRun = (client) => client.pid === runPid;
  const windows = runLengthWindows(samples, isRun, ...(isDrawer ? [isDrawer] : []));
  return {
    drawer: isDrawer ? lowestShare(windows, isDrawer) : null,
    busy: lowestShare(windows, () => true),
    outside: lowestShare(windows, outside),
    outside_call: Number(shareOver(samples, outside).toFixed(3)),
    top_outside: topOutside(samples, outside),
  };
}

export function requireDrawingAllTheTime(what, ioreg) {
  if (!(ioreg.busy >= GPU_BUSY)) {
    inconclusive(`${what}: beside the always-drawing process the GPU was busy as little as ${ioreg.busy} of a run's length, as ioreg counts every client, under the ${GPU_BUSY} that shows it drawing all the time (outside the run's tree: ${JSON.stringify(ioreg.top_outside)})`);
  }
}

export function requireOutsideUse(what, ioreg) {
  if (!(ioreg.outside >= OUTSIDE_FLOOR)) {
    inconclusive(`${what}: the processes outside the run's tree used as little as ${ioreg.outside} of a run's length of GPU time, as ioreg counts them (${JSON.stringify(ioreg.top_outside)}), under the ${OUTSIDE_FLOOR} that lets every run be held to 0.5; the run's own work and, with the display awake, WindowServer took the rest, so run with the display asleep (README)`);
  }
}

function topOutside(samples, outside) {
  const byCommand = new Map();
  const a = samples[0];
  const b = samples.at(-1);
  for (const [id, client] of b.clients) {
    if (!outside(client)) continue;
    byCommand.set(client.command, (byCommand.get(client.command) ?? 0) + (client.ns - (a.clients.get(id)?.ns ?? 0)) / 1e9 / ((b.at - a.at) / 1000));
  }
  return [...byCommand].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([command, share]) => ({ command, share: Number(share.toFixed(3)) }));
}

export function readingLine(way, reply, ioreg) {
  const gpu = reply.limits.gpu;
  return JSON.stringify({ way, verdict: gpu.verdict, p95_ms: gpu.runs.map((r) => r.p95_ms), gpu_others: sharesOf(gpu), shared: gpu.others?.shared, unread: gpu.others?.unread, ioreg });
}
