import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, CLOAK, GREY, KEY, REPO, SKIN, TIMEOUT, askedKeyProblems, drawingArgs, drawsOnTheAskedGround, figure, inconclusive, job, keyRecordProblems, none,
  openWorld, pngOf, type Json, type Outcome, type World,
} from './helpers.ts';

const LIMIT_MS = 20;
const RUNS = 5;
const PAIRS = 3;
const SIDE = 1024;
const CLOAKED = figure(GREY, [[0, 0, 24, 10, CLOAK], [0, 10, 24, 12, SKIN]], SIDE / 64);
const READ = 'the drawing on a 1,024 px reference that wears a violet cloak over 12% of its opaque pixels';

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

async function msUntilAsked(w: World, args: Json, holds: (r: Outcome, from: number) => void): Promise<number> {
  const from = w.provider.submits.length;
  const start = performance.now();
  const r = await job(w, args);
  const draw = w.provider.submits.slice(from).find((s) => s.stage === 'draw');
  expect(draw, `the drawing reached the provider: ${r.text.slice(0, 1500)}`).toBeDefined();
  holds(r, from);
  return draw!.at - start;
}

async function addedBeforeTheAsk(w: World, reference: Buffer, take: number): Promise<number> {
  const added: number[] = [];
  for (let pair = 0; pair < PAIRS; pair++) {
    const read = (): Promise<number> => msUntilAsked(w, drawingArgs(w, `a wanderer in a violet cloak, take ${take}.${pair}`, 1, reference, {}, SIDE), (r, from) => none([
      ...askedKeyProblems(w, from, KEY.green, READ),
      ...keyRecordProblems(w, r, 1, { color: KEY.green, chosen: 'auto', lean: { magenta: 0.12, green: 0, blue: 0 } }, READ),
    ], READ));
    const unread = (): Promise<number> => msUntilAsked(w, drawingArgs(w, `a wanderer in a violet cloak with no reference, take ${take}.${pair}`, 1, null, {}, SIDE), () => undefined);
    if ((take + pair) % 2) {
      const without = await unread();
      added.push((await read()) - without);
    } else {
      const withReference = await read();
      added.push(withReference - (await unread()));
    }
  }
  return Math.max(0, added.sort((a, b) => a - b)[Math.floor(PAIRS / 2)]!);
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judgedAddedTime(plant?: string): Promise<{ status: string; told: string }> {
  const w = await openWorld(plant ? { plant } : {});
  drawsOnTheAskedGround(w, [CLOAKED]);
  const reference = pngOf(CLOAKED);
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  await addedBeforeTheAsk(w, reference, 0);
  const runs: number[] = [];
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  for (let take = 1; take <= RUNS; take++) {
    const start = loadavg()[0]!;
    const mark = idleMark();
    runs.push(await addedBeforeTheAsk(w, reference, take));
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
  }
  const v = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: fingerprint(), loads, idle });
  const told = `${plant ? `planted ${plant}: ` : ''}time added before the ask by reading a 1,024 px reference, each run the median of ${PAIRS} alternated pairs (with the reference less without it, none counted under 0): ${runs.map((x) => x.toFixed(1)).join(', ')} ms against ${LIMIT_MS} ms, cores idle over each ${coresShown(idle)}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(`${AC[5]} ${told}`);
  return { status: v.status, told };
}

describe(`${AC[5]} budget on the reference Mac: reading a 1,024 px reference adds under 20 ms before the ask, judged by scripts/benchmark.mjs judgeLimit`, () => {
  it(`${AC[5]} a drawing whose 1,024 px reference is read before the ask reaches the provider under 20 ms later than the same drawing with no reference to read, five runs after a warm-up`, async () => {
    const { status, told } = await judgedAddedTime();
    expect(status, told).not.toBe('FAIL');
    if (status !== 'PASS') inconclusive(told);
  }, TIMEOUT);

  it(`${AC[5]} planted key-read-slow, which spends 60 ms more reading the reference before the ask, reads FAIL against the 20 ms budget`, async () => {
    const { status, told } = await judgedAddedTime('key-read-slow');
    expect(status, told).not.toBe('PASS');
    if (status !== 'FAIL') inconclusive(told);
  }, TIMEOUT);
});
