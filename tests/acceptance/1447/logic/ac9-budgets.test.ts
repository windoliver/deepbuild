import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, LogicProcess, REPO, TIMEOUT, baseLogic, changeLogic, inconclusive, livePiece, onLogic, openCall, show, stepCall, type JsonObject,
} from './helpers.ts';
import { STEPS, drawn, play, plainPiece, type Played } from './played.ts';
import { asker, plain } from './programs.ts';

const ID = AC[9];
const RUNS = 5;
const LIMIT = 1.05;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

function changeKnowsLive(bin: string): void {
  const piece = livePiece(asker(), { images: true });
  const [opened, stepped] = onLogic(bin, [openCall(piece), stepCall('s1', 2)]);
  expect(opened?.['ok'], `the change's deep-logic opens a piece with a live block and an image slot, so this run compares the change with the merge base: ${show(opened)}`).toBe(true);
  const steps = (stepped?.['steps'] ?? []) as JsonObject[];
  expect(steps.length > 0 && steps.every((s) => typeof s['frame'] === 'string' && typeof s['images'] === 'object'), `the change's step records of a piece with images carry frame and images: ${show(stepped)}`).toBe(true);
}

describe(`AC9 ${ID} budgets compared with the merge base: a piece with no live block changes no frame hash and adds no step time`, () => {
  it(`AC9 ${ID} a piece with no live block plays ${STEPS} steps to the merge base's step hashes, arrays and deep hashes, its step records carrying no frame and no images`, async () => {
    const change = changeLogic();
    changeKnowsLive(change);
    const reference = baseLogic();
    const piece = plainPiece(plain());
    const ran: Played[] = [];
    for (const bin of [reference.bin, change]) {
      const p = new LogicProcess(bin);
      try { ran.push(await play(p, piece, bin === change ? 'the change' : `the merge base ${reference.sha.slice(0, 12)}`)); } finally { await p.close(); }
    }
    const [then, now] = ran as [Played, Played];
    expect(now.records.length, `the change ran ${STEPS} steps`).toBe(STEPS);
    expect(now.records.filter((r) => 'frame' in r || 'images' in r).map((r) => r['step']), 'no step record of a piece with no live block carries frame or images').toEqual([]);
    const differ = now.records.map(drawn).flatMap((row, k) => (row === drawn(then.records[k] ?? {}) ? [] : [`step ${k}: ${row.slice(0, 300)} against the merge base's ${drawn(then.records[k] ?? {}).slice(0, 300)}`]));
    expect(differ, `every step's hash and arrays equal the merge base's ${reference.sha.slice(0, 12)}:\n${differ.slice(0, 5).join('\n')}`).toEqual([]);
    expect(now.deepHashes, 'every step call ends on the merge base\'s deep hashes').toEqual(then.deepHashes);
    expect(now.track, 'the session recorded the merge base\'s track').toEqual(then.track);
  }, TIMEOUT);

  it(`AC9 ${ID} a piece with no live block adds no step time: the change's step time over ${STEPS} steps of play within ${LIMIT} of the merge base's, five runs after a warm-up judged by scripts/benchmark.mjs judgeLimit`, async () => {
    const change = changeLogic();
    changeKnowsLive(change);
    const reference = baseLogic();
    const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const piece = plainPiece(plain());
    const then = new LogicProcess(reference.bin);
    const now = new LogicProcess(change);
    try {
      const ratio = async (k: number): Promise<{ ratio: number; base: number; change: number }> => {
        const order = k % 2 === 0 ? [then, now] : [now, then];
        const times = new Map<LogicProcess, number>();
        for (const p of order) times.set(p, (await play(p, piece, p === now ? 'the change' : 'the merge base')).stepNs);
        return { ratio: times.get(now)! / times.get(then)!, base: times.get(then)!, change: times.get(now)! };
      };
      await ratio(1);
      const readings: { ratio: number; base: number; change: number }[] = [];
      const loads: { start: number; end: number }[] = [];
      const idle: (number | null)[] = [];
      for (let k = 0; k < RUNS; k++) {
        const start = loadavg()[0]!;
        const mark = idleMark();
        readings.push(await ratio(k));
        idle.push(idleSince(mark));
        loads.push({ start, end: loadavg()[0]! });
      }
      const v = judgeLimit({ limit: LIMIT, runs: readings.map((r) => r.ratio), fingerprint: fingerprint(), loads, idle });
      const told = `the change's step time over the merge base's ${reference.sha.slice(0, 12)}: ${readings.map((r) => `${r.ratio.toFixed(4)} (${(r.change / 1000).toFixed(1)} µs against ${(r.base / 1000).toFixed(1)} µs)`).join(', ')} against ${LIMIT}; cores idle ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
      console.log(`${ID} ${told}`);
      expect(v.status, told).not.toBe('FAIL');
      if (v.status !== 'PASS') inconclusive(told);
    } finally {
      await then.close();
      await now.close();
    }
  }, TIMEOUT);
});
