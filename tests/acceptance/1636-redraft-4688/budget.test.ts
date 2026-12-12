import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BARK, DOC, INSTANCES, LEAF, VARIANTS, answerOf, asAgent, benchmark, budgetDoc, cores, field, fitReference, forestDoc, isObject, list, look,
  oneMinuteLoad, pinLoad, release, runLine, show, showLine, treeBuilds, type Load,
} from './helpers.ts';

const pinned = pinLoad();
const LIMIT_MS = 20;
const RUNS = 5;
const BUILDS = 20;
const TRIANGLES = 20_000;
const ABOUT = 0.1;

let dir = '';
let showBin = '';
let gpuBin = '';
const blocked: string[] = [];

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'deep-1636-redraft-'));
  try { showBin = release('deep-show', 'deep-show'); } catch (e) { blocked.push(String(e)); }
  try { gpuBin = release('deep-gpu-layer', 'deep-gpu'); } catch (e) { blocked.push(String(e)); }
  // deadline: two release builds of canvas binaries, each bounded by its own cargo timeout
}, 1_000_000);

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe('#1636.2d5eb798 the tree budget on release builds', () => {
  it('#1636.2d5eb798 a 4-level tree of about 20,000 triangles builds in under 20 ms in release deep-show, five runs after a warm-up judged by judgeLimit on each run\'s idle cores beside a one-minute load pinned above the cores', async (ctx) => {
    if (!showBin) throw Error(`BLOCKED: release deep-show didn't build: ${blocked.join(' | ')}`);
    const bench = await benchmark();
    const calls = Array.from({ length: BUILDS }, () => ({ call: 'geometry', doc: DOC, items: ['tree'], t: '0s', timings: true }));
    const line = showLine(dir, asAgent(budgetDoc()), calls);
    const warm = treeBuilds(answerOf('deep-show run', runLine(showBin, line)), BUILDS);

    const triangles = list(warm.row['indices']).length / 3;
    expect(Math.abs(triangles - TRIANGLES) <= ABOUT * TRIANGLES, `the budget tree has about ${TRIANGLES} triangles (within ${ABOUT * 100}%): it has ${triangles}`).toBe(true);
    const levels = Math.max(0, ...list(warm.row['branches']).map((b) => { const v = field(b, 'level'); return typeof v === 'number' ? v : 0; }));
    expect(levels, `the budget tree has 4 levels: its branch rows read ${show(list(warm.row['branches']).slice(0, 2))}`).toBe(4);

    const runs: number[] = [];
    const idle: (number | null)[] = [];
    const loads: Load[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = oneMinuteLoad();
      const mark = bench.idleMark();
      const ran = runLine(showBin, line);
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: oneMinuteLoad() });
      const { ms } = treeBuilds(answerOf('deep-show run', ran), BUILDS);
      runs.push(ms.reduce((a, b) => a + b, 0) / ms.length);
    }
    expect(loads.every((l) => l.start >= cores() && l.end >= cores()), `the one-minute load is pinned at ${pinned}, above the ${cores()} cores: read ${show(loads)}`).toBe(true);

    const fp = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: fp, loads, idle });
    const told = `tree build ms, mean of ${BUILDS} builds a run: ${runs.map((x) => x.toFixed(3)).join(', ')} against ${LIMIT_MS}; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute load pinned at ${pinned}; ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    if (verdict.status === 'INCONCLUSIVE') {
      const judgeable = fitReference(fp, bench.references) && idle.every((c) => c !== null && c >= 1000);
      if (judgeable) expect(verdict.status, `on a fit reference Mac with one core or more idle over every run the judge read INCONCLUSIVE, so it read the load: ${told}`).not.toBe('INCONCLUSIVE');
      ctx.skip(`INCONCLUSIVE: ${told}`);
    }
    expect(verdict.status, told).toBe('PASS');
    // deadline: a warm-up and five deep-show processes of twenty tree builds each
  }, 300_000);

  it('#1636.2d5eb798 10,000 instances of 8 seeded tree variants draw in one instanced draw per (variant, material) in release deep-gpu\'s color pass', () => {
    if (!gpuBin) throw Error(`BLOCKED: release deep-gpu didn't build: ${blocked.join(' | ')}`);
    const forest = join(dir, 'forest.json');
    writeFileSync(forest, JSON.stringify(forestDoc()));
    const answer = answerOf('deep-gpu run', runLine(gpuBin, { out: dir, calls: [{ call: 'view3d', doc: forest, look: look(), size: [512, 512], fps: 30, frames: 1, counts: true }] }));
    const reply = list(answer['replies'])[0];
    if (answer['ok'] !== true || field(reply, 'code') !== undefined) throw Error(`BLOCKED: deep-gpu didn't draw the forest: ${show(answer)}`);
    const draws = list(field(list(field(reply, 'frames'))[0], 'draws')).filter((d) => field(d, 'pass') === 'color' && field(d, 'of') === 'forest');

    const groups = new Map<string, number[]>();
    for (const d of draws) {
      if (!isObject(d)) continue;
      const key = `${String(d['mesh'])} in ${String(d['material'])}`;
      const n = d['instances'];
      groups.set(key, [...(groups.get(key) ?? []), typeof n === 'number' ? n : Number.NaN]);
    }
    const expected = VARIANTS.flatMap((v) => [BARK, LEAF].map((m) => `${v} in ${m}`)).sort();
    const seen = [...groups.keys()].sort();
    expect(seen, `the forest draws each of its 8 variants in bark and leaf: color-pass draws of the forest read ${show(draws.slice(0, 20))}`).toEqual(expected);

    const split = [...groups].filter(([, g]) => g.length !== 1).map(([key, g]) => `${key}: ${g.length} draws`);
    expect(split, `one instanced draw per (variant, material); ${draws.length} color-pass draws of the forest`).toEqual([]);

    const per = INSTANCES / VARIANTS.length;
    const short = [...groups].filter(([, g]) => g[0] !== per).map(([key, g]) => `${key}: ${show(g)}`);
    expect(short, `each (variant, material) draw holds that variant's ${per} of the ${INSTANCES} instances`).toEqual([]);
    // deadline: one deep-gpu process drawing one frame of the 10,000-instance forest
  }, 180_000);
});
