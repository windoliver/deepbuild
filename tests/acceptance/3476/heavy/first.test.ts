import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AC } from '../criteria.ts';
import { BOUND, commitsOf, expectBoundedCommits, HOUR, removeTemps, T0, tempDir } from '../helpers.ts';
import { cloneHome, fixture, judgeAll, LONG_SESSION, MB, mb, needBuild, pass, PLANTED_ONE_COMMIT, refreshed, shownRun, textSizes, transcriptPath, type Refreshed } from './run.ts';

afterAll(removeTemps);

const RISE = 64 * MB;
const NOW = T0 + HOUR;
let dir = '';
let snapshot = '';
let sizes: number[] = [];
let text = 0;

beforeAll(() => {
  needBuild();
  dir = tempDir('first');
  snapshot = join(dir, 'snapshot');
  const written = fixture('write', transcriptPath(snapshot), 100 * MB);
  expect(written.bytes, '#2365\'s first fixture: the transcript is 100 MB').toBeGreaterThanOrEqual(100 * MB);
  pass(snapshot, T0);
  sizes = textSizes(snapshot, T0, LONG_SESSION, join(dir, 'sizes.json'));
  text = sizes.reduce((sum, size) => sum + size, 0);
  expect(text, `the fixture: the copy's ${sizes.length} messages hold many times the bound of text (${mb(text)})`).toBeGreaterThan(50 * BOUND);
  console.log(`${AC(3)} the fixture: ${sizes.length} messages, ${mb(text)} of text, the longest ${mb(Math.max(...sizes))}`);
}, 7_200_000);

async function firstIndexOnAClone(tag: string, o: { plant?: string; append?: boolean }): Promise<Refreshed> {
  const home = join(dir, tag);
  cloneHome(snapshot, home);
  try {
    const r = await refreshed(home, NOW, { watch: LONG_SESSION, ...o });
    console.log(`${tag}: ${shownRun(r)}, ${r.steps.length - 1} step(s) of the session's rows${r.error ? `, error: ${r.error}` : ''}`);
    return r;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
let measured: Promise<Refreshed[]> | undefined;
const sixFirstIndexes = (): Promise<Refreshed[]> => (measured ??= (async () => {
  const runs: Refreshed[] = [];
  for (let k = 0; k < 6; k++) runs.push(await firstIndexOnAClone(`first-${k}${k ? '' : '-warm-up'}`, { append: true }));
  return runs;
})());

describe(`${AC(3)} the first index of that 100 MB transcript`, () => {
  it(`${AC(3)} is made in commits that each hold at most the bound`, async () => {
    const runs = await sixFirstIndexes();
    expect(runs.map((r) => r.error).filter(Boolean), 'every first index ends without an error').toEqual([]);
    for (const [k, r] of runs.entries()) expectBoundedCommits(commitsOf(r.steps, sizes), sizes.length, `${AC(3)} first index ${k} of 6`);
  }, 14_400_000);

  it(`${AC(3)} an event appended while it runs is committed between two of its commits`, async () => {
    const runs = await sixFirstIndexes();
    const problems = runs.flatMap((r, k) => {
      const a = r.appended;
      if (!a) return [`first index ${k}: no event was appended: the session's rows never changed while it ran`];
      if (a.error) return [`first index ${k}: the append failed: ${a.error}`];
      if (a.heldAtCommit === null) return [`first index ${k}: the event appended with ${a.heldAtAppend} of ${sizes.length} messages indexed was never seen in the log`];
      return a.heldAtAppend > 0 && a.heldAtCommit < sizes.length && a.whileRunning ? []
        : [`first index ${k}: the index held ${a.heldAtAppend} of ${sizes.length} messages at its first commit, when the event was appended, and ${a.heldAtCommit} of ${sizes.length} when the event was in the log${a.whileRunning ? '' : ', after the refresh had ended'}`];
    });
    if (problems.length) throw Error(`${AC(3)} the event was not committed between two commits of the first index: ${problems.join(' | ')}`);
  }, 14_400_000);

  it(`${AC(3)} raises the process's resident memory by under 64 MB: a reading off the reference Macs, never a pass`, async () => {
    const five = (await sixFirstIndexes()).slice(1);
    await judgeAll([
      { name: `${AC(3)} resident memory rises by under 64 MB`, limit: RISE, runs: five.map((r) => Math.max(0, r.rise)), shown: five.map((r) => `peak resident memory ${mb(r.peakRss)} from ${mb(r.rssStart)}: +${mb(r.rise)}`) },
    ], five.map((r) => r.load));
  }, 14_400_000);

  it(`${AC(3)} (planted) a refresh that puts the session in one commit fails, naming the commit's size`, async () => {
    const r = await firstIndexOnAClone('planted-one-commit', { plant: PLANTED_ONE_COMMIT });
    expect(r.error, 'the planted refresh ends without an error').toBeNull();
    let said = '';
    try {
      expectBoundedCommits(commitsOf(r.steps, sizes), sizes.length, `${AC(3)} the planted refresh`);
    } catch (error) {
      said = (error as Error).message;
    }
    expect(said, 'the criterion fails on the planted refresh, naming the commit\'s size').toMatch(new RegExp(`a commit held \\d+\\.\\d\\d MB of text \\(messages 1 to ${sizes.length} of ${sizes.length}\\), over the bound of 1\\.00 MB`));
    expect(Number(/a commit held (\d+\.\d\d) MB of text/.exec(said)?.[1]), 'the size named is the whole session\'s text').toBeCloseTo(text / MB, 1);
  }, 14_400_000);
});
