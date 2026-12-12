import { existsSync, readFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import type * as OsModule from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BASE, COUNTED_FRAMES, Clock, GEOMETRY_PASS, Inconclusive, LOOK, REPO, TIMED_FRAMES, WARM_FRAMES, baseBuilt, brief, count, geometryP50, isObject, ownBuilt, underLease,
  type Counted, type Json,
} from './drive.ts';

const os = createRequire(import.meta.url)('node:os') as typeof OsModule;
const PINNED = os.cpus().length + 8;
Object.assign(os, { loadavg: (): number[] => [PINNED, PINNED, PINNED] });
syncBuiltinESMExports();

interface Load { start: number; end: number }
interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
interface Reference { name: string; model: string; chip: string; memoryBytes: number }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  references: Reference[];
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

const ID = '#3507.dc916f1d';
const PAST = 1.1;
const AT_MOST = 1.05;
const SAME = 0.005;
const REPORTED = 0.005;
const ROUNDS = 5;
// deadline: every child this folder starts is stopped once 16 minutes have gone, under the test's own 18
const FOLDER_MS = 16 * 60_000;
const REPORT = join(REPO, 'docs', 'evidence', '3507', 'README.md');
const REPORT_COUNTS = join(REPO, 'docs', 'evidence', '3507', 'counts.json');
const SHADED_LINE = /^Shaded on `every_pass`: (\d+(?:\.\d+)?) a covered pixel\b/m;
const GEOMETRY_LINE = /^Geometry pass: (.+)$/m;

function unfit(machine: Machine): string[] {
  const why: string[] = [];
  if (!bench.references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)) {
    why.push(`${String(machine.model)} (${String(machine.chip)}, ${String(machine.memoryBytes)} B) is none of ${bench.references.map((r) => r.name).join(' or ')}`);
  }
  if (machine.power !== 'ac') why.push(`power is ${String(machine.power)}, not mains`);
  if (machine.lowPowerMode !== false) why.push(`Low Power Mode is ${String(machine.lowPowerMode)}`);
  if (machine.thermalState !== 'nominal') why.push(`the thermal state is ${String(machine.thermalState)}`);
  if (!machine.macosBuild) why.push('the macOS build is missing');
  return why;
}

const shown = (c: Counted): string => `${c.count.toFixed(4)} a covered pixel (the mean over ${c.frames} frames of each frame's shaded over covered; frames from ${c.least.toFixed(4)} to ${c.most.toFixed(4)})`;

interface Rounds { runs: number[]; loads: Load[]; idle: (number | null)[] }

function rounds(gpus: { own: string; base: string }, look: Json, clock: Clock): Rounds {
  const out: Rounds = { runs: [], loads: [], idle: [] };
  for (let round = 0; round <= ROUNDS; round++) {
    const start = os.loadavg()[0]!;
    const mark = bench.idleMark();
    const order: ('own' | 'base')[] = round % 2 ? ['base', 'own'] : ['own', 'base'];
    const p50 = { own: 0, base: 0 };
    for (const side of order) p50[side] = geometryP50(gpus[side], look, clock, `${side === 'own' ? 'this checkout\'s' : 'the merge base\'s'} deep-gpu view3d of every_pass, round ${round}`);
    const idle = bench.idleSince(mark);
    const end = os.loadavg()[0]!;
    const ratio = p50.own / p50.base;
    console.log(`${ID} round ${round}${round === 0 ? ' (warm-up)' : ''}: ${GEOMETRY_PASS} p50 ${p50.own.toFixed(3)} ms against the merge base's ${p50.base.toFixed(3)} ms, ${ratio.toFixed(4)} times; ${String(idle)} thousandths of a core idle; load ${start}/${end}`);
    if (round === 0) continue;
    out.runs.push(ratio);
    out.loads.push({ start, end });
    out.idle.push(idle);
  }
  return out;
}

describe(`${ID} the every-pass fixture's count, and the change it decides`, () => {
  it(`${ID} the report gives the every-pass fixture's count; past 1.1 a covered pixel the change brings it to 1.05 or under and the geometry pass's p50 over five alternated rounds is no higher than the merge base's; at 1.1 or under no pass changes and the report says so`, async (ctx) => {
    if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: the count and the geometry pass are read on Metal, on a Mac of a reference model; this is ${process.platform}, with no GPU to draw on (BLOCKED for the count, never a pass)`);
    const first = unfit(bench.fingerprint());
    if (first.length) return ctx.skip(`INCONCLUSIVE: nothing was built or drawn, since this machine can't judge the rounds: ${first.join('; ')}`);
    const clock = new Clock(FOLDER_MS);
    try {
      const own = ownBuilt(clock);
      const base = baseBuilt(clock);
      const look = JSON.parse(readFileSync(LOOK, 'utf8')) as Json;
      const { before, after, timed } = await underLease('the count and the geometry pass\'s rounds', async () => {
        const b = await count(base.show, clock, `the merge base's (${BASE}) overdraw view of every_pass`);
        const a = await count(own.show, clock, 'this checkout\'s overdraw view of every_pass');
        console.log(`${ID} every_pass, the merge base ${BASE}: ${shown(b)}`);
        console.log(`${ID} every_pass, this checkout: ${shown(a)}`);
        if (b.count > PAST) {
          expect(a.count, `the merge base's count is ${b.count.toFixed(4)} a covered pixel, past ${PAST}, so the change brings it to ${AT_MOST} or under; this checkout's is ${shown(a)}`).toBeLessThanOrEqual(AT_MOST);
        } else {
          expect(Math.abs(a.count - b.count), `the merge base's count is ${b.count.toFixed(4)} a covered pixel, ${PAST} or under, so no pass changes and the count stays the merge base's; this checkout's is ${shown(a)}`).toBeLessThanOrEqual(SAME);
        }
        return { before: b, after: a, timed: rounds({ own: own.gpu, base: base.gpu }, look, clock) };
      });
      const changes = before.count > PAST;

      const machine = bench.fingerprint();
      const limit = changes ? 1 : Number.POSITIVE_INFINITY;
      const verdict = bench.judgeLimit({ limit, runs: timed.runs, fingerprint: machine, loads: timed.loads, idle: timed.idle });
      const said = `${GEOMETRY_PASS} p50 over ${TIMED_FRAMES - WARM_FRAMES} frames, this checkout's over the merge base's, in ${ROUNDS} alternated rounds: ${timed.runs.map((r) => r.toFixed(4)).join(', ')} against ${changes ? `${limit} (a pass changed)` : 'no limit (no pass changes; the rounds ask only whether this machine can judge now)'}; idle ${timed.idle.map(String).join(', ')} thousandths of a core; on ${String(machine.model)} macOS ${String(machine.macosBuild)}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
      console.log(`${ID} ${said}`);
      expect(verdict.status, `FAIL ${said}`).not.toBe('FAIL');
      expect(['PASS', 'INCONCLUSIVE'], `the judge's verdict: ${said}`).toContain(verdict.status);
      if (verdict.status === 'INCONCLUSIVE') {
        const now = unfit(machine);
        const loaded = timed.idle.some((idle) => idle === null || idle < 1000);
        expect(now.length > 0 || loaded, `FAIL: on a fit reference Mac, with a core or more idle over every round, the judge read INCONCLUSIVE: it read the load (${PINNED}, above the ${os.cpus().length} cores), not the cores the rounds left idle: ${said}`).toBe(true);
        return ctx.skip(`INCONCLUSIVE ${said}`);
      }

      expect(existsSync(REPORT), 'the PR\'s report, docs/evidence/3507/README.md, is in the checkout').toBe(true);
      const text = readFileSync(REPORT, 'utf8');
      const line = SHADED_LINE.exec(text);
      expect(line, 'the report gives the every-pass fixture\'s count on its line "Shaded on `every_pass`: <n> a covered pixel"').not.toBeNull();
      const reported = Number(line![1]);
      const near = [before.count, after.count].some((c) => Math.abs(reported - c) <= REPORTED);
      expect(near, `the report's every_pass count, ${reported}, is the one read here (within ${REPORTED}): the merge base's ${before.count.toFixed(4)}, this checkout's ${after.count.toFixed(4)}`).toBe(true);
      expect(existsSync(REPORT_COUNTS), 'the report\'s frame by frame counts, docs/evidence/3507/counts.json, are in the checkout').toBe(true);
      const kept = JSON.parse(readFileSync(REPORT_COUNTS, 'utf8')) as Json;
      const fixtures = isObject(kept) ? kept['fixtures'] : undefined;
      const every = isObject(fixtures) ? fixtures['every_pass'] : undefined;
      const keptCount = isObject(every) ? every['a_covered_pixel'] : undefined;
      expect(isObject(every) && every['frames'] === COUNTED_FRAMES && typeof keptCount === 'number' && Math.abs(keptCount - reported) <= REPORTED, `counts.json's every_pass holds ${COUNTED_FRAMES} frames and the count the report's line gives: ${brief(isObject(every) ? { frames: every['frames'] ?? null, a_covered_pixel: keptCount ?? null } : every ?? null)}`).toBe(true);
      const geometry = GEOMETRY_LINE.exec(text);
      const unchanged = geometry !== null && geometry[1]!.trim() === 'unchanged';
      if (changes) {
        expect(geometry !== null && !unchanged, `the merge base's count is ${before.count.toFixed(4)}, past ${PAST}, so a pass changed and the report's "Geometry pass:" line says how: it reads ${geometry ? `"${geometry[0]}"` : 'nothing'}`).toBe(true);
      } else {
        expect(unchanged, `the merge base's count is ${before.count.toFixed(4)}, ${PAST} or under, so no pass changes and the report says so on its line "Geometry pass: unchanged": it reads ${geometry ? `"${geometry[0]}"` : 'nothing'}`).toBe(true);
      }
    } catch (error) {
      if (error instanceof Inconclusive) return ctx.skip(`INCONCLUSIVE ${error.message}`);
      throw error;
    }
  },
  // deadline: the folder's builds, the two counts and the rounds stop at 16 minutes; the lane stops a file at 20
  18 * 60_000);
});
