import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AC } from '../criteria.ts';
import { expectGainOnly, HOUR, removeTemps, T0, tempDir, type Gain } from '../helpers.ts';
import {
  cloneHome, copyParts, fixture, judgeAll, LONG_SESSION, MB, mb, needBuild, pass, PLANTED_WHOLE, refreshed, sessionIn, shownRun, textSizes, transcriptPath, writeLaterSession,
  type Refreshed,
} from './run.ts';

afterAll(removeTemps);

const LIMITS = { ms: 1000, gapMs: 50, rise: 64 * MB };
const NOW = T0 + 3 * HOUR;
let dir = '';
let snapshot = '';
let grown: { copyBytes: number; addedBytes: number; addedMessages: number; messages: number };

beforeAll(async () => {
  needBuild();
  dir = tempDir('gain');
  snapshot = join(dir, 'snapshot');
  const first = fixture('write', transcriptPath(snapshot), 100 * MB);
  expect(first.bytes, '#2365\'s first fixture: the transcript is 100 MB').toBeGreaterThanOrEqual(100 * MB);
  pass(snapshot, T0);
  expect((await refreshed(snapshot, T0)).error, 'BLOCKED: the 100 MB transcript must be indexed before it gains 1 MB').toBeNull();
  writeLaterSession(snapshot);
  pass(snapshot, T0 + HOUR);
  const settled = await refreshed(snapshot, T0 + HOUR);
  expect(settled.error, 'BLOCKED: the later session must be indexed before the long one gains 1 MB').toBeNull();
  const before = copyParts(snapshot, T0 + HOUR, LONG_SESSION);
  const held = textSizes(snapshot, T0 + HOUR, LONG_SESSION, join(dir, 'before.json')).length;
  expect(sessionIn(settled, LONG_SESSION).heldAfter, `already archived and indexed: the index holds the transcript's ${held} messages`).toBe(held);
  const gained = fixture('append', transcriptPath(snapshot), MB);
  expect(gained.bytes - first.bytes, 'it gains 1 MB').toBeGreaterThanOrEqual(MB);
  pass(snapshot, T0 + 2 * HOUR);
  const after = copyParts(snapshot, T0 + 2 * HOUR, LONG_SESSION);
  const messages = textSizes(snapshot, T0 + 2 * HOUR, LONG_SESSION, join(dir, 'after.json')).length;
  const kept = before.parts.length;
  if (after.parts.length <= kept || before.parts.some((part, n) => after.parts[n]?.sha !== part.sha) || after.bytes === null) {
    throw Error(`BLOCKED: the pass didn't record what the transcript gained as parts after the ${kept} it had: ${after.parts.length} part(s) now`);
  }
  const addedBytes = after.parts.slice(kept).reduce((sum, part) => sum + (part.size ?? Number.NaN), 0);
  expect(addedBytes, 'the parts the pass added hold about the megabyte gained').toBeLessThan(2 * MB);
  grown = { copyBytes: after.bytes, addedBytes, addedMessages: messages - held, messages };
  console.log(`${AC(1)} the fixture: a copy of ${mb(after.bytes)} in ${after.parts.length} parts, ${held} messages indexed; the pass added ${mb(addedBytes)} in ${after.parts.length - kept} part(s), ${grown.addedMessages} messages`);
}, 7_200_000);

const gainOf = (r: Refreshed): Gain => {
  const s = sessionIn(r, LONG_SESSION);
  return { session: LONG_SESSION, ...grown, heldBefore: s.heldBefore, heldAfter: s.heldAfter, put: s.put, putAgain: s.putAgain, readBytes: r.read.bytes };
};
async function refreshOnAClone(tag: string, plant?: string): Promise<Refreshed> {
  const home = join(dir, tag);
  cloneHome(snapshot, home);
  try {
    const r = await refreshed(home, NOW, plant ? { plant } : {});
    console.log(`${tag}: ${shownRun(r)}${r.error ? `, error: ${r.error}` : ''}`);
    return r;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
let measured: Promise<Refreshed[]> | undefined;
const sixRefreshes = (): Promise<Refreshed[]> => (measured ??= (async () => {
  const runs: Refreshed[] = [];
  for (let k = 0; k < 6; k++) runs.push(await refreshOnAClone(`refresh-${k}${k ? '' : '-warm-up'}`));
  return runs;
})());

describe(`${AC(1)} on #2365's first fixture, a 100 MB transcript already archived and indexed that gains 1 MB`, () => {
  it(`${AC(1)} the refresh after the pass reads only the parts that pass added and puts only the messages they hold`, async () => {
    const runs = await sixRefreshes();
    expect(runs.map((r) => r.error).filter(Boolean), 'every refresh ends without an error').toEqual([]);
    for (const [k, r] of runs.entries()) expectGainOnly(gainOf(r), `${AC(1)} refresh ${k} of 6`);
  }, 7_200_000);

  it(`${AC(1)} (planted) a refresh that reads the copy whole fails, naming the bytes read`, async () => {
    const gain = gainOf(await refreshOnAClone('planted-whole', PLANTED_WHOLE));
    let said = '';
    try {
      expectGainOnly(gain, `${AC(1)} the planted refresh`);
    } catch (error) {
      said = (error as Error).message;
    }
    expect(said, 'the criterion fails on the planted refresh, naming the bytes read').toMatch(/the refresh read \d+ bytes from the store, where the parts the pass added hold \d+/);
    expect(Number(/the refresh read (\d+) bytes/.exec(said)?.[1]), `the bytes named are at least the whole copy's ${grown.copyBytes}`).toBeGreaterThanOrEqual(grown.copyBytes);
  }, 7_200_000);
});

describe(`${AC(2)} that refresh ends within 1 s, raises resident memory by under 64 MB and serves a 5 ms timer at least every 50 ms`, () => {
  it(`${AC(2)} five refreshes after a warm-up, judged by the perf lane's judge: a reading off the reference Macs, never a pass`, async () => {
    const five = (await sixRefreshes()).slice(1);
    expect(five.map((r) => r.error).filter(Boolean), 'every refresh ends without an error').toEqual([]);
    await judgeAll([
      { name: `${AC(2)} the refresh ends within 1 s`, limit: LIMITS.ms, runs: five.map((r) => r.ms), shown: five.map((r) => `${r.ms.toFixed(0)} ms`) },
      { name: `${AC(2)} the 5 ms timer is served at least every 50 ms`, limit: LIMITS.gapMs, runs: five.map((r) => r.maxGapMs), shown: five.map((r) => `longest unserved stretch ${r.maxGapMs.toFixed(1)} ms`) },
      { name: `${AC(2)} resident memory rises by under 64 MB`, limit: LIMITS.rise, runs: five.map((r) => Math.max(0, r.rise)), shown: five.map((r) => `peak resident memory ${mb(r.peakRss)} from ${mb(r.rssStart)}: +${mb(r.rise)}`) },
    ], five.map((r) => r.load));
  }, 7_200_000);
});
