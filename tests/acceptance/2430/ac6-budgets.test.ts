import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultScript, meshArgs } from '../125/jobs/helpers.ts';
import {
  AC, JUMP, REPO, STILL_SIZE, TIMEOUT, TOOL, canvasFrame, deliversClips, encodeClip, file, frameNames, inconclusive, job, motionArgs, openWorld, pngOf,
  statusOf, still, type Json, type World,
} from './helpers.ts';

const RUNS = 5;
const PAIRS = 3;
const CLIP_FRAMES = 145;
const CLIP_LIMIT_S = 60;
const STILL_LIMIT_MS = 150;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judged(what: string, limit: number, unit: string, run: (k: number) => Promise<number>): Promise<{ status: string; told: string }> {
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
  const told = `${what}: five runs ${runs.map((x) => x.toFixed(3)).join(', ')} ${unit} against ${limit} ${unit}, cores idle over each ${coresShown(idle)}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(`${AC[6]} ${told}`);
  return { status: v.status, told };
}

async function keyedClipSeconds(plant?: string): Promise<{ status: string; told: string }> {
  const clip = encodeClip(Array.from({ length: CLIP_FRAMES }, (_, i) => canvasFrame({ lift: JUMP[i % JUMP.length]! })));
  const w = await openWorld(plant ? { plant } : {});
  const reference = pngOf(still());
  return judged(`${plant ? `planted ${plant}: ` : ''}a 145-frame 720 px clip keyed and registered, from the provider serving its last byte to deep_job's reply`, CLIP_LIMIT_S, 's', async (k) => {
    const prompt = `the wanderer jumps again and again, take ${k}`;
    deliversClips(w, { [prompt]: clip });
    const from = w.provider.downloads.length;
    const r = await job(w, motionArgs(w, prompt, reference, STILL_SIZE, { action: 'jumps again and again', loop: false, duration: 6 }));
    const replied = performance.now();
    expect(statusOf(r), `the 145-frame clip, take ${k}, is done: ${r.text.slice(0, 1200)}`).toBe('done');
    expect(frameNames(r).length, `the 145-frame clip, take ${k}, gives a flipbook of 145 frames`).toBe(CLIP_FRAMES);
    const served = w.provider.downloads.slice(from).find((d) => d.name === 'clip' && d.status === 200);
    expect(served, `the provider served the clip of take ${k} once, so the take was no cache hit`).toBeDefined();
    return (replied - served!.done) / 1000;
  });
}

async function msToCall(w: World, args: Json, stage: string): Promise<number> {
  const from = w.provider.submits.length;
  const start = performance.now();
  const r = await job(w, args);
  const call = w.provider.submits.slice(from).find((s) => s.stage === stage);
  expect(call, `the ${stage} job reached the provider: ${r.text.slice(0, 1200)}`).toBeDefined();
  expect(statusOf(r), `the ${stage} job is done: ${r.text.slice(0, 1200)}`).toBe('done');
  return call!.at - start;
}

async function stillDrawingAddedMs(plant?: string): Promise<{ status: string; told: string }> {
  const w = await openWorld(plant ? { plant } : {});
  const reference = pngOf(still());
  w.provider.script = (stage, body) => (stage === 'draw' ? { files: { frame_0: reference } } : defaultScript(stage, body));
  const path = file(w, 'still-for-the-budget.png', reference);
  const drawing = (take: string): Json => ({ op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt: `the wanderer standing, take ${take}`, frames: 1, size: STILL_SIZE }), inputs: [{ name: 'reference', path }] });
  return judged(`${plant ? `planted ${plant}: ` : ''}a drawing with no motion, its time to the provider's call less a mesh job's on the same hub, each run the median of ${PAIRS} alternated pairs, none counted under 0`, STILL_LIMIT_MS, 'ms', async (k) => {
    const added: number[] = [];
    for (let pair = 0; pair < PAIRS; pair++) {
      const take = `${k}.${pair}`;
      const draw = (): Promise<number> => msToCall(w, drawing(take), 'draw');
      const mesh = (): Promise<number> => msToCall(w, meshArgs(`a standing figure, take ${take}`), 'text-to-3d');
      if ((k + pair) % 2) {
        const m = await mesh();
        added.push((await draw()) - m);
      } else {
        const d = await draw();
        added.push(d - (await mesh()));
      }
    }
    return Math.max(0, added.sort((a, b) => a - b)[Math.floor(PAIRS / 2)]!);
  });
}

describe(`${AC[6]} budgets on the reference Mac, judged by scripts/benchmark.mjs judgeLimit: a 145-frame clip keyed under 60 s, and a drawing with no motion gains no work`, () => {
  it(`${AC[6]} keying and registering a 145-frame 720 px clip takes under 60 s from the provider's last byte to deep_job's reply, five runs after a warm-up`, async () => {
    const { status, told } = await keyedClipSeconds();
    expect(status, told).not.toBe('FAIL');
    if (status !== 'PASS') inconclusive(told);
  }, TIMEOUT);

  it(`${AC[6]} planted clip-key-slow, which waits 0.5 s a frame while keying, reads FAIL against the 60 s budget`, async () => {
    const { status, told } = await keyedClipSeconds('clip-key-slow');
    expect(status, told).not.toBe('PASS');
    if (status !== 'FAIL') inconclusive(told);
  }, TIMEOUT);

  it(`${AC[6]} a drawing with no motion reaches its provider within ${STILL_LIMIT_MS} ms of a mesh job's time on the same hub, as at the merge base`, async () => {
    const { status, told } = await stillDrawingAddedMs();
    expect(status, told).not.toBe('FAIL');
    if (status !== 'PASS') inconclusive(told);
  }, TIMEOUT);

  it(`${AC[6]} planted drawing-still-slow, which waits 200 ms before a drawing's call when it has no motion, reads FAIL against the ${STILL_LIMIT_MS} ms budget`, async () => {
    const { status, told } = await stillDrawingAddedMs('drawing-still-slow');
    expect(status, told).not.toBe('PASS');
    if (status !== 'FAIL') inconclusive(told);
  }, TIMEOUT);
});
