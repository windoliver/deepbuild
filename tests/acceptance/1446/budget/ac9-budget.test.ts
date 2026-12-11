import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { childEnv, own } from '../../325/helpers.ts';
import { REPO, TIMEOUT, deep, job, openWorld, shaOf, show, statusOf, stored, type Json, type World } from '../../125/jobs/helpers.ts';
import { packageDigest } from '../../../../packages/extension-host/src/index.ts';

const AC9 = 'AC9 #1446.314aed33';
const RUNS = 5;
const LIMIT_MS = 20;
const FOUR_MB = 4 * 1024 * 1024;
const SIZE = [1024, 1024];
const MODEL = 'noise';
const PACKAGE = { id: 'acceptance/noise-pictures', version: '1.0.0' };
const TOOL = `${MODEL}@${PACKAGE.version}`;
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const clock = (): number => performance.timeOrigin + performance.now();

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}
interface Side { said: Json[]; trips: [number, number][]; ready: Json | undefined; stderr(): string; heard(found: (value: Json) => boolean): Promise<boolean> }
interface Call { prompt: string; size: string; seed: number | null; status: number; bytes: number; png_bytes: number; png_sha256: string; answered: number; finished: number }
interface Budget { w: World; log: string; endpoint: string; probe: Side }

async function startSide(script: string, args: string[], home: string, readyKey: string): Promise<Side> {
  const child = spawn(process.execPath, [join(FIXTURES, script), ...args], { env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
  own(child.pid);
  const said: Json[] = [];
  const trips: [number, number][] = [];
  const listeners = new Set<(value: Json | undefined) => void>();
  let ended = false;
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-2000); });
  createInterface({ input: child.stdout! }).on('line', (text) => {
    let value: Json | undefined;
    try { value = JSON.parse(text) as Json; } catch { value = undefined; }
    if (!value) return;
    if (Array.isArray(value.trip)) trips.push(value.trip as [number, number]);
    else said.push(value);
    for (const listen of [...listeners]) listen(value);
  });
  child.on('exit', () => { ended = true; for (const listen of [...listeners]) listen(undefined); });
  const heard = (found: (value: Json) => boolean): Promise<boolean> => new Promise((resolve) => {
    if (said.some(found)) return resolve(true);
    if (ended) return resolve(false);
    const listen = (value: Json | undefined): void => {
      if (value !== undefined && !found(value)) return;
      listeners.delete(listen);
      resolve(value !== undefined);
    };
    listeners.add(listen);
  });
  const isReady = (value: Json): boolean => readyKey in value || 'error' in value || 'refused' in value;
  const ready = (await heard(isReady)) ? said.find(isReady) : undefined;
  return { said, trips, ready, stderr: () => err, heard };
}

function noisePackage(w: World, endpoint: string): string {
  const dir = join(w.base.tmp, 'noise-pictures');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), readFileSync(join(REPO, 'tests/acceptance/1944/fixtures/served.ts.fixture'), 'utf8'));
  writeFileSync(join(dir, 'probe.json'), JSON.stringify({ models: [{ name: MODEL, endpoint }] }));
  const manifest = {
    ...PACKAGE, access: { words: [] },
    models: [{ name: MODEL, provider: 'images@1', model: 'noise-1024', license: 'LicenseRef-acceptance-noise', sizes: [SIZE], timeout: 120, max_bytes: 16 * 1024 * 1024, concurrent: 1 }],
    requires: { preview: ['deep.registerModel'] },
  };
  const file = join(dir, 'deepbuild.json');
  writeFileSync(file, `${JSON.stringify({ ...manifest, digest: `d1:${'0'.repeat(64)}` }, null, 2)}\n`);
  writeFileSync(file, `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
  return dir;
}

async function openBudgetWorld(): Promise<Budget> {
  const w = await openWorld();
  const log = join(w.base.tmp, 'noise-calls.jsonl');
  writeFileSync(log, '');
  const server = await startSide('images-server.mjs', [log], w.base.home, 'port');
  if (typeof server.ready?.port !== 'number') throw Error(`BLOCKED: the loopback image fixture didn't start: ${show(server.ready ?? null)} ${server.stderr()}`);
  const endpoint = `http://127.0.0.1:${server.ready.port}/v1`;
  const installed = await deep(w, ['install', noisePackage(w, endpoint)]);
  if (installed.code !== 0) throw Error(`the image model ${MODEL} (provider images@1 at ${endpoint}, sizes [[1024, 1024]]) in ${PACKAGE.id} didn't install: exit ${installed.code}: ${installed.out}`);
  const listed = await job(w, { op: 'list' });
  const kinds = Array.isArray(listed.value.kinds) ? listed.value.kinds as Json[] : [];
  const tools = (kinds.find((k) => k.kind === 'drawing')?.tools ?? []) as Json[];
  if (!tools.some((t) => t.tool === TOOL)) throw Error(`deep_job lists no tool ${TOOL} for drawing once ${PACKAGE.id} installed: ${show(tools.length ? tools : listed.value, 800)}`);
  const probe = await startSide('loop-probe.mjs', [w.hub.socket, join(w.hub.root, 'control.token')], w.base.home, 'ready');
  if (probe.ready?.ready !== true) throw Error(`BLOCKED: the probe on the hub's socket wasn't taken as a cli connection: ${show(probe.ready ?? null)} ${probe.stderr()}`);
  return { w, log, endpoint, probe };
}

const callsOf = (log: string): Call[] => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Call);
async function longestHoldWhileStored(b: Budget, prompt: string): Promise<number> {
  const r = await job(b.w, { op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt, frames: 1, size: SIZE, alpha: false }), inputs: [] });
  const replied = clock();
  const probed = await b.probe.heard((v) => Array.isArray(v.trip) && Number(v.trip[0]) >= replied);
  expect(probed, `the probe on the hub's socket had a line answered that it sent after deep_job's reply for "${prompt}": ${b.probe.stderr()}`).toBe(true);
  expect(statusOf(r), `the drawing "${prompt}" on ${TOOL} is done: ${r.text.slice(0, 1200)}`).toBe('done');
  const calls = callsOf(b.log).filter((c) => c.prompt === prompt);
  expect(calls.length, `the fixture got one call of its own for "${prompt}", so the run was no cache hit or join: ${show(calls)}`).toBe(1);
  const call = calls[0]!;
  expect(call.status === 200 && call.size === '1024x1024' && call.bytes >= FOUR_MB, `the fixture answered "${prompt}" with a 1024x1024 PNG in an answer of at least ${FOUR_MB} bytes: ${show({ ...call, prompt: undefined })}`).toBe(true);
  const sha = shaOf(r, 'frame.0');
  expect(sha, `frame.0 of "${prompt}" is kept as the PNG the fixture answered, byte for byte`).toBe(call.png_sha256);
  expect(stored(b.w, sha)?.length, `the evidence store holds frame.0 ${sha} by its hash`).toBe(call.png_bytes);
  const during = b.probe.trips.filter(([sent, back]) => back >= call.answered && sent <= replied);
  expect(during.length, `the probe had lines on the hub's socket between the fixture's answer and deep_job's reply for "${prompt}"`).toBeGreaterThan(0);
  return Math.max(...during.map(([sent, back]) => back - sent));
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judged(what: string, limit: number, run: (k: number) => Promise<number>): Promise<void> {
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  await run(RUNS);
  const runs: number[] = [];
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0]!;
    const mark = idleMark();
    runs.push(await run(k));
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
  }
  const v = judgeLimit({ limit, runs, fingerprint: fingerprint(), loads, idle });
  const told = `${what}: five runs ${runs.map((x) => x.toFixed(2)).join(', ')} ms against ${limit} ms, cores idle over each ${coresShown(idle)}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(told);
  expect(v.status, told).not.toBe('FAIL');
  if (v.status !== 'PASS') throw Error(`INCONCLUSIVE: ${told}; this is not a pass`);
}

describe(`${AC9} budgets: decoding and storing a 4 MB answer from an images@1 model holds the hub's event loop under 20 ms, on a real hub, judged on the reference Mac by scripts/benchmark.mjs judgeLimit`, () => {
  it(`${AC9} decoding and storing a 4 MB answer holds the hub's event loop under 20 ms: the longest a line on the hub's socket waited for its answer, from the fixture's answer leaving to deep_job's reply`, async () => {
    const b = await openBudgetWorld();
    await judged('the hub\'s event loop held while a 4 MB answer was decoded and stored', LIMIT_MS, (k) => longestHoldWhileStored(b, `static for the event-loop budget, run ${k}`));
  }, TIMEOUT);
});
