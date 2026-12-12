import { mkdtempSync, rmSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LIMIT_MS, MERGE_BASE, PARTS, audit, baseShow, benchmark, fitReference, headShow, scenario, show, type Audited, type Benchmark, type Load } from './helpers.ts';

const RUNS = 5;
const ROUNDS = 20;
const REGRESSION = 0.5;

let dir = '';
let headBin = '';
let baseBin = '';
let baseSha = '';
const blocked: string[] = [];

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'deep-3226-redraft-budget-b-'));
  const head = join(dir, 'deep-show-head');
  const headError = headShow(head);
  if (headError === '') headBin = head;
  else blocked.push(`head: ${headError}`);
  const base = join(dir, 'deep-show-base');
  const made = baseShow(base);
  baseSha = made.sha;
  if (made.error === '') baseBin = base;
  else blocked.push(`merge base: ${made.error}`);
  // deadline: on each side a debug build, the kit and a release build of deep-show, each bounded by its own timeout
}, 12_000_000);

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

interface Timed { audited: Audited; idle: number | null; load: Load }

function timed(bench: Benchmark, bin: string, side: string, k: number): Timed {
  const evidence = mkdtempSync(join(dir, `evidence-${side}-${k}-`));
  const start = loadavg()[0] ?? Number.NaN;
  const mark = bench.idleMark();
  const audited = audit(bin, scenario(evidence), side);
  const idle = bench.idleSince(mark);
  const load = { start, end: loadavg()[0] ?? Number.NaN };
  rmSync(evidence, { recursive: true, force: true });
  return { audited, idle, load };
}

const perThousand = (ms: number): number => (ms * 1000) / PARTS;
const cores = (c: number | null): string => (c === null ? 'unread' : (c / 1000).toFixed(2));
const p50 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.5) - 1] ?? Number.NaN;

describe(`#3226.5104c23d the scene audit's budget on release deep-show, compared with the merge base`, () => {
  it(`#3226.5104c23d the scene audit of 1,000 parts stays within 500 ms per 1,000 parts: release deep-show's timing.check_ms on five runs after a warm-up, judged by judgeLimit on each run's idle cores`, async (ctx) => {
    if (!headBin) throw Error(`BLOCKED: release deep-show didn't build: ${blocked.join(' | ')}`);
    const bench = await benchmark();
    const warm = timed(bench, headBin, 'head', 0);
    const runs: number[] = [];
    const idle: (number | null)[] = [];
    const loads: Load[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const t = timed(bench, headBin, 'head', k);
      runs.push(perThousand(t.audited.checkMs));
      idle.push(t.idle);
      loads.push(t.load);
    }
    const fp = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: fp, loads, idle });
    const told = `audit ms per 1,000 parts over ${PARTS} parts (warm-up ${perThousand(warm.audited.checkMs).toFixed(3)}, ${warm.audited.result}, ${warm.audited.issues} issues): ${runs.map((x) => x.toFixed(3)).join(', ')} against ${LIMIT_MS}; cores idle over each run ${idle.map(cores).join(', ')}; one-minute load ${show(loads)}; ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    expect(verdict.status, told).not.toBe('BLOCKED');
    if (verdict.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${told}`);
    expect(verdict.status, told).toBe('PASS');
    // deadline: a warm-up and five deep-show processes, each bounded by its own spawn timeout
  }, 1_800_000);

  it(`#3226.5104c23d the scene audit at head is no more than 50% above the merge base's at p50, 20 alternated rounds a side after a warm-up round, judged by compare on a fit reference Mac with a core idle over every run`, async (ctx) => {
    if (!headBin || !baseBin) throw Error(`BLOCKED: release deep-show didn't build on both sides: ${blocked.join(' | ')}`);
    const bench = await benchmark();
    const sides: [string, string][] = [['head', headBin], ['base', baseBin]];
    const ms: Record<string, number[]> = { head: [], base: [] };
    const idle: (number | null)[] = [];
    const results = new Set<string>();
    for (let round = 0; round <= ROUNDS; round++) {
      const order = round % 2 ? [...sides].reverse() : sides;
      for (const [side, bin] of order) {
        const t = timed(bench, bin, side, round);
        results.add(`${side} ${t.audited.result} with ${t.audited.issues} issues`);
        if (round === 0) continue;
        ms[side]!.push(t.audited.checkMs);
        idle.push(t.idle);
      }
    }
    const head = { p50Ms: p50(ms['head']!) };
    const base = { p50Ms: p50(ms['base']!) };
    const fp = bench.fingerprint();
    const told = `audit check_ms over ${PARTS} parts, head p50 ${head.p50Ms.toFixed(3)} vs merge base ${MERGE_BASE} (${baseSha.slice(0, 12)}) p50 ${base.p50Ms.toFixed(3)}; head ${ms['head']!.map((x) => x.toFixed(2)).join(', ')}; base ${ms['base']!.map((x) => x.toFixed(2)).join(', ')}; ${[...results].join('; ')}; least idle ${cores(idle.reduce<number | null>((a, c) => (a === null || c === null ? null : Math.min(a, c)), Number.POSITIVE_INFINITY))} cores of ${cpus().length}; machine ${show(fp)}`;
    console.log(told);
    let regression = '';
    try {
      bench.compare({ id: 'scene-audit-3226', margin: REGRESSION, limits: {} }, head, base, ['p50Ms']);
    } catch (e) {
      regression = String(e instanceof Error ? e.message : e);
    }
    if (regression.includes('missing')) throw Error(`BLOCKED: a side's p50 can't be read: ${regression}: ${told}`);
    const judgeable = fitReference(fp, bench.references) && idle.every((c) => c !== null && c >= 1000);
    if (!judgeable) ctx.skip(`INCONCLUSIVE: a reading, not a budget result: off a fit reference Mac or under a core idle in a run${regression ? `; it read ${regression}` : ''}: ${told}`);
    expect(regression, told).toBe('');
    // deadline: 42 deep-show processes, each bounded by its own spawn timeout
  }, 3_600_000);
});
