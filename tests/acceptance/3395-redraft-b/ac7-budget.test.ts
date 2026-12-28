import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, buildGpu, inconclusive, p95, requireMetal, runGpu, shown, timedFiles, useDir, useGpu, type JsonObject } from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { writeMap } from '../3257/helpers.ts';
import { AC, CARD_COUNT, HD, bench, buildBase, cardsDoc, drawnHashes, gpuMsOf, judge, load, timedCall, timingProblem, useBase, type Load } from './helpers.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const FILE = 'tests/acceptance/3395-redraft-b/ac7-budget.test.ts';
const RUNS = 5;
const SCENES = ['mask', 'opaque'] as const;
type Scene = (typeof SCENES)[number];
const LIMITS: Record<Scene, number> = { mask: 1.1, opaque: 1.05 };

describe(`${AC[7]} what the spread cutoff costs at 1080p`, () => {
  it(`${AC[7]} 1,000 mask cards at 1080p take under 1.1 times the merge base's GPU time at p95 and the same cards with no mask map no longer, on the reference Mac`, async () => {
    expect(timedFiles(), `scripts/lanes.mjs runs ${FILE} in timed, the local preflight's perf step`).toContain(FILE);
    requireMetal();
    const out = dir();
    const map = writeMap(out, 'fence', fence());
    const first = [{ name: 'cards-mask', doc: cardsDoc('cards-mask', map.sha, 'mask') }];
    const [after] = drawnHashes(bin(), out, first, [map], ['final']);
    const [before] = drawnHashes(base(), out, first, [map], ['final']);
    expect(after!.final, `the ${CARD_COUNT} mask cards' first frame differs from the merge base's, so what is timed is the spread cutoff`).not.toBe(before!.final);

    const problem = await timingProblem();
    if (problem) inconclusive(`the budget is judged only on a reference Mac at rest, and nothing was timed here: ${problem}`);

    const scratch = mkdtempSync(join(tmpdir(), 'deep-3395-release-'));
    try {
      const change = buildGpu(scratch, true);
      expect(change.error, 'the release binary builds: cargo build --locked --release --bin deep-gpu').toBe('');
      const mergeBase = buildBase(scratch, true);
      expect(mergeBase.error, 'the merge base\'s release binary builds').toBe('');
      const calls = SCENES.map((s) => timedCall(out, `cards-${s}`, cardsDoc(`cards-${s}`, map.sha, s), map));
      const p95s = (binary: string, what: string): Record<Scene, number> => {
        const replies = runGpu(binary, out, calls);
        return Object.fromEntries(SCENES.map((s, i) => [s, p95(gpuMsOf(replies[i]!, `${what}, the ${s} cards`))])) as Record<Scene, number>;
      };
      const run = (k: number): Record<Scene, number> => {
        const sides = k % 2 ? [['the merge base', mergeBase.bin], ['this checkout', change.bin]] : [['this checkout', change.bin], ['the merge base', mergeBase.bin]];
        const read = Object.fromEntries(sides.map(([what, binary]) => [what!, p95s(binary!, `run ${k}, ${what!}`)])) as Record<string, Record<Scene, number>>;
        const ratios = Object.fromEntries(SCENES.map((s) => [s, read['this checkout']![s] / read['the merge base']![s]])) as Record<Scene, number>;
        console.log(`${AC[7]} run ${k}: p95 GPU ms ${SCENES.map((s) => `${s} ${read['this checkout']![s].toFixed(3)} against ${read['the merge base']![s].toFixed(3)}, ${ratios[s].toFixed(3)} times`).join('; ')}`);
        return ratios;
      };
      run(0);
      const b = await bench();
      const runs: Record<Scene, number>[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let k = 1; k <= RUNS; k++) {
        const mark = b.idleMark();
        const start = load();
        runs.push(run(k));
        loads.push({ start, end: load() });
        idle.push(b.idleSince(mark));
      }
      const judged: [string, JsonObject][] = [];
      for (const s of SCENES) judged.push([`the ${s} cards at ${HD.join(' × ')}, p95 GPU time over the merge base's (limit ${LIMITS[s]})`, await judge(LIMITS[s], runs.map((r) => r[s]), loads, idle)]);
      for (const [name, v] of judged) console.log(`${AC[7]} ${name}: ${String(v['status'])} ${shown(v['runs'] ?? null)} idle ${JSON.stringify(idle)}${v['reason'] ? ` (${String(v['reason'])})` : ''}`);
      expect(judged.filter(([, v]) => v['status'] === 'FAIL').map(([n, v]) => `${n}: ${shown(v)}`), 'no budget fails').toEqual([]);
      const open = judged.filter(([, v]) => v['status'] !== 'PASS');
      if (open.length) inconclusive(open.map(([n, v]) => `${n}: ${String(v['status'])} ${String(v['reason'] ?? '')}`).join('; '));
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }, 4 * TIMEOUT);
});
