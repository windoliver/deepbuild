import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { DOC, flatPiece, local, type JsonObject, type Views } from './fixtures.ts';
import { REPO, arr, obj, redact, runGpu, show } from './helpers.ts';

const EXAMPLES = join(REPO, 'packs', 'examples');
const read = (file: string): JsonObject => JSON.parse(readFileSync(join(EXAMPLES, file), 'utf8')) as JsonObject;
export const CASTLE_SIZE: [number, number] = [1920, 1080];

export function castlePiece(id: string, views: Views, cap?: number): JsonObject {
  const doc = read('castle.json');
  const items = doc['items'] as Record<string, JsonObject>;
  const drawn = Object.keys(items).filter((k) => !/^(camera|material)@/.test(String(items[k]!['kind'])));
  const halves = Object.fromEntries(['w', 'e'].map((anchor, k) => [`view_${k + 1}`, {
    id: `view_${k + 1}`, name: `View ${k + 1}`, order: `z${k}`, kind: 'overlay.view@1', params: { camera: 'cam', include: ['stage'], size: [0.5, 1], anchor, player: k + 1 },
  }]));
  const requires = obj(doc['requires'], 'the castle\'s requires');
  return {
    ...doc, id, size: CASTLE_SIZE, safe: 0, local: local({ views }), controls: { moves: (flatPiece(id).doc['controls'] as JsonObject)['moves']! },
    requires: { ...requires, modules: { ...(requires['modules'] as JsonObject), input: '^1' } }, collections: { stage: { members: drawn } },
    budget: { class: 'showpiece', ...(cap === undefined ? {} : { frame_gpu_ms: cap }) }, items: views === 'split' ? { ...items, ...halves } : items,
  };
}

const FRAMES = 40;
const KEPT = 30;
const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); return (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2; };
function frameGpuMs(dir: string, views: Views, size: [number, number], what: string): number {
  const doc = join(dir, `castle-${views}.json`);
  writeFileSync(doc, JSON.stringify({ ...castlePiece(DOC(7), views), size }));
  const [reply] = runGpu(dir, [{
    call: 'view3d', doc, look: read('castle.look.json'), size, packs: [join(REPO, 'packs', 'composites-1.0.0')], frames: FRAMES, fps: 30, timings: true, capture: [],
  }], what);
  expect(reply!['code'], `${what}: the castle is drawn, not refused: ${show(reply)}`).toBeUndefined();
  const ms = arr(reply!['frames'], `${what}: frames`).slice(FRAMES - KEPT).map((f) => Number(obj(f, `${what}: a frame`)['gpu_ms']));
  expect(ms.length === KEPT && ms.every((v) => Number.isFinite(v) && v > 0), `${what}: each frame reports its GPU time, got ${show(ms, 400)}`).toBe(true);
  return median(ms);
}
interface Run { frame: number; halves: number }
const HALF: [number, number] = [CASTLE_SIZE[0] / 2, CASTLE_SIZE[1]];
function readRun(dir: string, what: string): Run {
  const frame = frameGpuMs(dir, 'split', CASTLE_SIZE, `${what}, the frame of two views`);
  return { frame, halves: 2 * frameGpuMs(dir, 'shared', HALF, `${what}, one view's half`) };
}

const LEASE = join(process.env['HOME'] ?? tmpdir(), '.cache', 'deepbuild-gpu', 'lease');
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
function takeLease(): { held: true; release: () => void } | { held: false; why: string } {
  mkdirSync(dirname(LEASE), { recursive: true });
  for (let tries = 0; tries < 2; tries++) {
    try {
      const fd = openSync(LEASE, 'wx');
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return { held: true, release: () => { if (readFileSync(LEASE, 'utf8').trim() === String(process.pid)) unlinkSync(LEASE); } };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      const holder = Number(readFileSync(LEASE, 'utf8').trim());
      if (Number.isInteger(holder) && holder > 0 && alive(holder)) return { held: false, why: `another GPU job, process ${holder}, holds the machine's GPU lease` };
      unlinkSync(LEASE);
    }
  }
  return { held: false, why: 'the machine\'s GPU lease could not be taken' };
}

export type Status = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED';
export interface Reading { status: Status; reason: string; runs: Run[]; limit: number }
interface Bench {
  fingerprint: () => JsonObject;
  judgeMachine: (machine: JsonObject) => { status: Status; reason?: string };
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; loads: { start: number; end: number }[]; idle: (number | null)[] }) => { status: Status; reason?: string };
}
const RUNS = 5;
export const SHOWPIECE_GPU_MS = 10;
export async function readTwoViews(dir: string): Promise<Reading> {
  const limit = SHOWPIECE_GPU_MS;
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
  const machine = bench.fingerprint();
  const place = bench.judgeMachine(machine);
  if (place.status !== 'PASS') return { status: 'INCONCLUSIVE', reason: redact(place.reason ?? ''), runs: [], limit };
  const lease = takeLease();
  if (!lease.held) return { status: 'INCONCLUSIVE', reason: lease.why, runs: [], limit };
  try {
    readRun(dir, 'the warm-up');
    const runs: Run[] = [];
    const idle: (number | null)[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const mark = bench.idleMark();
      const start = loadavg()[0]!;
      runs.push(readRun(dir, `run ${k}`));
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: loadavg()[0]! });
    }
    const judge = (ms: number[]): ReturnType<Bench['judgeLimit']> => bench.judgeLimit({ limit, runs: ms, fingerprint: machine, loads, idle });
    const [atMost, atLeast] = [judge(runs.map((r) => r.frame + r.halves)), judge(runs.map((r) => r.frame))];
    if (atMost.status === 'PASS') return { status: 'PASS', reason: 'the frame and its two halves together hold the limit', runs, limit };
    if (atLeast.status === 'FAIL') return { status: 'FAIL', reason: redact(atLeast.reason ?? ''), runs, limit };
    return { status: 'INCONCLUSIVE', reason: `the frame's own time doesn't fail and its time with both halves doesn't pass: ${redact(atMost.reason ?? '')}`, runs, limit };
  } finally { lease.release(); }
}
