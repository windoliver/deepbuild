import { claimVerdict } from '../../../packages/gate/src/index.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CommandRun } from '../../../packages/checks-command/src/index.ts';
import type { Verdict } from '../../../packages/verdicts/src/index.ts';
import { build, caught, claimOf, frameText, ID, none, noReport, openWorld, osReport, pidOf, projectFrames, reasonsOf, runFixture, short, signalCause, type World } from './helpers.ts';

let w: World;
beforeAll(async () => { w = await openWorld(); });
afterAll(async () => { await w?.close(); });

interface CrashBody { usedImages: { name?: string; base: number }[]; threads: { frames: { imageOffset: number }[] }[]; faultingThread: number }
const baseOf = (body: CrashBody): number | undefined => body.usedImages.find((i) => i.name === 'crash')?.base;
const offsetOf = (body: CrashBody): number | undefined => body.threads[body.faultingThread]?.frames[0]?.imageOffset;
const literally = (text: string): RegExp => new RegExp(text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));

const keyOf = (run: CommandRun): string | null | undefined => signalCause(run)?.key;
const topOf = (run: CommandRun): string => {
  const top = projectFrames(run)[0];
  return top ? frameText(top) : 'no frame';
};

function sameKeyProblems(runs: CommandRun[]): string[] {
  const missing = runs.filter((r) => typeof keyOf(r) !== 'string');
  if (missing.length) return missing.map((r) => (signalCause(r) ? `${r.run} has no crash key` : noReport(r)));
  const keys = runs.map((r) => keyOf(r)!);
  return new Set(keys).size === 1 ? [] : [`one crash got ${new Set(keys).size} keys: ${keys.join(' and ')}`];
}

function distinctKeyProblems(here: CommandRun, there: CommandRun): string[] {
  const missing = [here, there].filter((r) => typeof keyOf(r) !== 'string');
  if (missing.length) return missing.map((r) => (signalCause(r) ? `${r.run} has no crash key` : noReport(r)));
  return keyOf(here) === keyOf(there) ? [`crashes at ${topOf(here)} and at ${topOf(there)} got one key ${keyOf(here)}`] : [];
}

function itemProblems(v: Verdict, checks: string[], counts: number[]): string[] {
  const problems: string[] = [];
  for (const check of checks) {
    const outcome = v.checks.find((c) => c.check === check)?.outcome;
    if (outcome !== 'FAIL') problems.push(`${check} reads ${String(outcome)}, not FAIL`);
  }
  const got = v.open_items.map((i) => i.count).sort();
  if (v.open_items.length !== counts.length || got.join() !== [...counts].sort().join()) {
    problems.push(`the verdict holds ${v.open_items.length} open items with counts ${got.join(', ') || 'none'}, not ${counts.length} with ${counts.join(', ')}: ${short(v.open_items.map((i) => i.text))}`);
  }
  return problems;
}

describe(`${ID.ac6} one crash keeps one key and one open item`, () => {
  it(`${ID.ac6} the fixture run twice gives two FAILs with one crash key and one open item of count 2, a rebuild at another load address keeps the key; a key over addresses fails naming both`, async () => {
    const debug = build('debug');
    const padded = build('padded');
    const first = await runFixture(w, debug, 'here');
    const second = await runFixture(w, debug, 'here');
    const rebuilt = await runFixture(w, padded, 'here');
    const [a, b] = (await Promise.all([first, rebuilt].map(async (r) => (await osReport(pidOf(r))).body))) as unknown as [CrashBody, CrashBody];
    if (baseOf(a) === baseOf(b) || offsetOf(a) === offsetOf(b)) throw Error(`BLOCKED: the rebuild didn't move crash_here: bases ${baseOf(a)} and ${baseOf(b)}, offsets ${offsetOf(a)} and ${offsetOf(b)}`);
    console.log(`PROOF ${ID.ac6} keys ${[first, second, rebuilt].map((r) => String(keyOf(r))).join(', ')}; rebuilt at base ${baseOf(b)} offset ${offsetOf(b)} from ${baseOf(a)} offset ${offsetOf(a)}`);
    none(sameKeyProblems([first, second, rebuilt]), 'two runs and a rebuild of one crash share one crash key');
    const v = claimVerdict(claimOf([{ check: 'null-deref-1', runner: './crash here', runs: [first] }, { check: 'null-deref-2', runner: './crash here', runs: [second] }]));
    console.log(`PROOF ${ID.ac6} verdict ${v.outcome}; open items ${short(v.open_items.map((i) => ({ text: i.text, count: i.count })))}`);
    expect(v.outcome, reasonsOf(v)).toBe('FAIL');
    none(itemProblems(v, ['null-deref-1', 'null-deref-2'], [2]), 'two FAILs of one crash share one open item whose count is 2');
    const planted = [await runFixture(w, debug, 'here', { plant: 'crash-key-by-address' }), await runFixture(w, debug, 'here', { plant: 'crash-key-by-address' })];
    const problems = sameKeyProblems(planted);
    console.log(`PROOF ${ID.ac6} crash-key-by-address: ${problems.join('; ')}`);
    caught(problems, literally(`${String(keyOf(planted[0]!))} and ${String(keyOf(planted[1]!))}`), 'the planted key over frame addresses gives two keys and fails, naming both');
  }, 180_000);
});

describe(`${ID.ac7} another crash gets another key and its own open item`, () => {
  it(`${ID.ac7} crash_there gets a different key and its own open item; a key over the signal alone merges the two and fails naming the frames`, async () => {
    const b = build('debug');
    const here = await runFixture(w, b, 'here');
    const there = await runFixture(w, b, 'there');
    console.log(`PROOF ${ID.ac7} ${topOf(here)} key ${String(keyOf(here))}; ${topOf(there)} key ${String(keyOf(there))}`);
    none(distinctKeyProblems(here, there), 'crash_here and crash_there get different keys');
    const v = claimVerdict(claimOf([{ check: 'crash-here', runner: './crash here', runs: [here] }, { check: 'crash-there', runner: './crash there', runs: [there] }]));
    console.log(`PROOF ${ID.ac7} verdict ${v.outcome}; open items ${short(v.open_items.map((i) => ({ text: i.text, count: i.count })))}`);
    none(itemProblems(v, ['crash-here', 'crash-there'], [1, 1]), 'each crash has its own open item');
    const planted = [await runFixture(w, b, 'here', { plant: 'crash-key-by-signal' }), await runFixture(w, b, 'there', { plant: 'crash-key-by-signal' })] as const;
    const problems = distinctKeyProblems(...planted);
    console.log(`PROOF ${ID.ac7} crash-key-by-signal: ${problems.join('; ')}`);
    caught(problems, /crash_here.*crash_there/, 'the planted key over the signal alone merges the two crashes and fails');
  }, 180_000);
});
