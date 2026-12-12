import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  build, cloneHome, commitProblems, emptyFixture, grow, HOUR, judge, MB, probe, readProblems, removeTemps, T0, tempDir, timed, transcriptPath,
  type ArchiveOut, type Fixture, type IndexOut, type RefreshOut, type Run,
} from './helpers.ts';

const ID1 = '#3476.6ce45168';
const ID2 = '#3476.9936caa6';
const ID3 = '#3476.26ce7fad';

const LIMITS = { ms: 1000, gapMs: 50, rise: 64 * MB };
const mb = (bytes: number): string => `${(bytes / MB).toFixed(1)} MB`;

let dir = '';
let fixture: Fixture = emptyFixture();
let archived: Promise<string> | undefined;
let warm: Promise<{ home: string; run: Run<IndexOut> }> | undefined;
let firstIndex: Promise<Run<IndexOut>[]> | undefined;
let grown: Promise<string> | undefined;
let refreshes: Promise<Run<RefreshOut>[]> | undefined;

beforeAll(() => {
  build();
  dir = tempDir('suite');
},
// deadline: the workspace packages' tsc builds and the release deep-evidence build, before any child loads them
900_000);
afterAll(removeTemps);

function archivedHome(): Promise<string> {
  archived ??= (async () => {
    const home = join(dir, 'archived');
    fixture = grow(transcriptPath(home), emptyFixture(), 100 * MB);
    const share = fixture.toolBytes / fixture.bytes;
    if (fixture.bytes < 100 * MB || share < 0.935 || share > 0.95 || fixture.longest < 2 * MB) {
      throw Error(`BLOCKED: #2365's first fixture is 100 MB, 94% of it tool results, with one line of 2 MB; this one is ${fixture.bytes} bytes, ${(share * 100).toFixed(2)}% tool results, its longest line ${fixture.longest} bytes`);
    }
    const out = await probe<ArchiveOut>(home, 'archive', T0);
    console.log(`setup: the 100 MB transcript (${fixture.bytes} bytes, ${fixture.lines} lines) archived in ${out.parts} part(s), ${out.copyBytes} bytes${out.error ? `, error: ${out.error}` : ''}`);
    if (out.error || out.copyBytes === 0) throw Error(`BLOCKED: the 100 MB transcript must be archived before it is indexed: ${out.error ?? 'no copy'}`);
    return home;
  })();
  return archived;
}

async function indexRun(label: string, plant = 'none'): Promise<{ home: string; run: Run<IndexOut> }> {
  const home = join(dir, label);
  cloneHome(await archivedHome(), home);
  const run = await timed(() => probe<IndexOut>(home, 'first-index', T0, plant));
  const index = run.out.commits.filter(([, rows]) => rows > 0);
  const largest = index.reduce((max, [text]) => Math.max(max, text), 0);
  console.log(`${label}: the first index in ${index.length} commits putting ${index.reduce((sum, [, rows]) => sum + rows, 0)} messages, the largest holding ${largest} bytes of text; the event's commit ${run.out.eventCommit}; ${run.out.ms.toFixed(0)} ms, resident memory +${mb(run.out.rise)} from ${mb(run.out.rssStart)}${run.out.error ? `, error: ${run.out.error}` : ''}`);
  return { home, run };
}

function warmIndex(): Promise<{ home: string; run: Run<IndexOut> }> {
  warm ??= indexRun('first-index-0');
  return warm;
}

function firstIndexRuns(): Promise<Run<IndexOut>[]> {
  firstIndex ??= (async () => {
    const runs = [(await warmIndex()).run];
    for (let k = 1; k <= 5; k++) {
      const { home, run } = await indexRun(`first-index-${k}`);
      rmSync(home, { recursive: true, force: true });
      runs.push(run);
    }
    return runs;
  })();
  return firstIndex;
}

function grownHome(): Promise<string> {
  grown ??= (async () => {
    const home = join(dir, 'grown');
    cloneHome((await warmIndex()).home, home);
    const before = fixture.bytes;
    fixture = grow(transcriptPath(home), fixture, MB);
    console.log(`setup: the archived and indexed transcript gains ${fixture.bytes - before} bytes`);
    return home;
  })();
  return grown;
}

async function refreshRun(label: string, plant = 'none'): Promise<Run<RefreshOut>> {
  const home = join(dir, label);
  cloneHome(await grownHome(), home);
  try {
    const run = await timed(() => probe<RefreshOut>(home, 'refresh', T0 + HOUR, plant));
    const r = run.out;
    console.log(`${label}: the pass added ${r.added} of ${r.parts} parts (${r.addedBytes} of ${r.copyBytes} bytes); the refresh read ${r.bytesRead} bytes (${r.readOutside} outside them) and put ${r.puts} messages of ${r.expected}; ${r.ms.toFixed(0)} ms, longest unserved stretch ${r.maxGapMs.toFixed(1)} ms, resident memory +${mb(r.rise)} from ${mb(r.rssStart)}${r.error ? `, error: ${r.error}` : ''}${r.passError ? `, pass error: ${r.passError}` : ''}`);
    return run;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

function refreshRuns(): Promise<Run<RefreshOut>[]> {
  refreshes ??= (async () => {
    const runs: Run<RefreshOut>[] = [];
    for (let k = 0; k <= 5; k++) runs.push(await refreshRun(`refresh-${k}`));
    return runs;
  })();
  return refreshes;
}

describe('#3476 the archive index on #2365\'s first fixture: a 100 MB transcript, archived and indexed, gains 1 MB', () => {
  it(`${ID3} the first index of the 100 MB transcript is made in commits that each hold at most the bound, an event appended while it runs is committed between two of them, and resident memory rises by under 64 MB; a planted refresh that puts the session in one commit fails, naming the commit's size`, async (ctx) => {
    const runs = await firstIndexRuns();
    const problems = runs.flatMap((r, k) => commitProblems(r.out).map((p) => `run ${k}${k ? '' : ' (warm-up)'}: ${p}`));
    expect(problems, `${ID3} every first index keeps each commit within ${MB} bytes of text and commits the event between two of them`).toEqual([]);

    const planted = await indexRun('first-index-one-commit', 'one-commit');
    rmSync(planted.home, { recursive: true, force: true });
    const said = commitProblems(planted.run.out).join(' | ');
    console.log(`the planted one-commit refresh: ${said}`);
    expect(said, `${ID3} the planted refresh that puts the session in one commit fails, naming the commit's size`).toMatch(/a commit holds \d+ bytes of text in \d+ messages/);

    const five = runs.slice(1);
    const v = await judge([
      { name: `${ID3} resident memory rises by under 64 MB over the first index`, limit: LIMITS.rise, runs: five.map((r) => Math.max(0, r.out.rise)), shown: five.map((r) => `+${mb(r.out.rise)} from ${mb(r.out.rssStart)}`) },
    ], five);
    expect(v.verdicts.filter((x) => x.status === 'FAIL').map((x) => x.told), `${ID3} FAIL`).toEqual([]);
    const open = v.verdicts.filter((x) => x.status !== 'PASS').map((x) => x.told);
    expect(v.fit ? open : [], `${ID3} on a fit reference Mac with a core or more idle over every run, the judge counts the runs: INCONCLUSIVE here means it read the load`).toEqual([]);
    if (open.length) ctx.skip(`INCONCLUSIVE ${open.join(' | ')}`);
  },
  // deadline: the 100 MB fixture, its first archive pass and seven first indexes of it, each in a child
  900_000);

  it(`${ID1} the refresh after the pass reads only the parts that pass added and puts only the messages they hold; a planted refresh that reads the copy whole fails, naming the bytes read`, async () => {
    const runs = await refreshRuns();
    const problems = runs.flatMap((r, k) => readProblems(r.out).map((p) => `run ${k}: ${p}`));
    expect(runs.filter((r) => r.out.added < 1 || r.out.expected < 1).map((r) => `${r.out.added} parts added, holding ${r.out.expected} messages`), `${ID1} each pass adds a part that holds messages`).toEqual([]);
    expect(problems, `${ID1} each refresh reads only the parts the pass added and puts only the messages they hold`).toEqual([]);

    const planted = await refreshRun('refresh-reads-whole', 'reads-whole');
    expect(planted.out.error, `${ID1} the planted refresh runs`).toBeNull();
    expect(planted.out.bytesRead, `${ID1} the planted refresh reads the whole copy`).toBeGreaterThanOrEqual(planted.out.copyBytes);
    const said = readProblems(planted.out).join(' | ');
    console.log(`the planted whole-copy refresh: ${said}`);
    expect(said, `${ID1} the planted refresh that reads the copy whole fails, naming the bytes read`).toContain(`read ${planted.out.bytesRead} bytes`);

    const five = runs.slice(1);
    const longest = Math.max(...five.map((r) => r.out.ms));
    const v = await judge([
      { name: `${ID1} the five refreshes whose reads and puts were counted`, limit: 2 * longest + 1, runs: five.map((r) => r.out.ms), shown: five.map((r) => `${r.out.ms.toFixed(0)} ms`) },
    ], five);
    const counted = v.verdicts.filter((x) => x.status !== 'PASS').map((x) => x.told);
    expect(v.fit ? counted : [], `${ID1} on a fit reference Mac with a core or more idle over every run, the judge counts the runs whose reads were counted: INCONCLUSIVE here means it read the load`).toEqual([]);
  },
  // deadline: seven refreshes, each a child that opens the record, runs the pass and the refresh after it
  900_000);

  it(`${ID2} that refresh ends within 1 s, raises the process's resident memory by under 64 MB, and the process serves a 5 ms timer at least every 50 ms throughout`, async (ctx) => {
    const runs = await refreshRuns();
    expect(runs.map((r) => r.out.error).filter((e) => e !== null), `${ID2} every refresh ends without an error`).toEqual([]);
    const five = runs.slice(1);
    const v = await judge([
      { name: `${ID2} the refresh ends within 1 s`, limit: LIMITS.ms, runs: five.map((r) => r.out.ms), shown: five.map((r) => `${r.out.ms.toFixed(0)} ms`) },
      { name: `${ID2} resident memory rises by under 64 MB`, limit: LIMITS.rise, runs: five.map((r) => Math.max(0, r.out.rise)), shown: five.map((r) => `+${mb(r.out.rise)} from ${mb(r.out.rssStart)}`) },
      { name: `${ID2} the 5 ms timer is served at least every 50 ms`, limit: LIMITS.gapMs, runs: five.map((r) => r.out.maxGapMs), shown: five.map((r) => `longest unserved stretch ${r.out.maxGapMs.toFixed(1)} ms`) },
    ], five);
    expect(v.verdicts.filter((x) => x.status === 'FAIL').map((x) => x.told), `${ID2} FAIL`).toEqual([]);
    const open = v.verdicts.filter((x) => x.status !== 'PASS').map((x) => x.told);
    expect(v.fit ? open : [], `${ID2} on a fit reference Mac with a core or more idle over every run, the judge counts the runs: INCONCLUSIVE here means it read the load`).toEqual([]);
    if (open.length) ctx.skip(`INCONCLUSIVE ${open.join(' | ')}`);
  },
  // deadline: the refreshes are shared with the criterion before; alone this test runs the setup and seven refreshes
  900_000);
});
