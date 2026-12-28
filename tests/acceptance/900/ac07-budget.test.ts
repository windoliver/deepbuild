import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { BUDGET_ENTRIES, BUDGET_ROWS, PLACE_COLUMNS, budgetDoc, budgetPlaces, budgetQueries, type Place } from './fixtures.ts';
import { AC, DOC, REPO, STEP, TIMEOUT, Script, binOf, inconclusive, none, prebuild, presented, rowsOf, runShow, scenario, show, textEntry, useTemp, type JsonObject } from './helpers.ts';

prebuild();
const temp = useTemp();
const LIMIT_MS = 1;
const RUNS = 5;
const ROWS = budgetPlaces();
const QUERIES = budgetQueries(ROWS);
const TRACK = QUERIES.map((q, k) => textEntry((2 * k + 2) * STEP, k, q));
const LAST_T = (2 * BUDGET_ENTRIES) * STEP;
const RANKING = budgetDoc('budget-ranking', ROWS, 'q');
const IDLE = budgetDoc('budget-idle', ROWS, 'idle');

interface Load { start: number; end: number }
interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark { fingerprint(): Record<string, unknown>; judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[] }): Verdict }

function playEntries(bin: string, document: JsonObject, what: string): number {
  const s = new Script();
  const shown = s.present(DOC(7), document);
  s.track(DOC(7), TRACK);
  for (const e of TRACK) s.eval(DOC(7), Number(e['t']));
  const sc = scenario(temp(), [DOC(7)], s.calls);
  const t0 = performance.now();
  const r = runShow(bin, sc, what);
  const ms = performance.now() - t0;
  presented(r[shown]!, what);
  return ms;
}
const holds = (p: Place, query: string): boolean => PLACE_COLUMNS.some((c) => p[c as keyof Place].toLowerCase().includes(query));

describe(`${AC[7]} ranking 5,000 rows over three columns, per entry, on the reference Mac`, () => {
  it(`${AC[7]} ranking 5,000 rows over three columns takes under 1 ms per entry, against the same rows whose query gets no entry`, async () => {
    const s = new Script();
    const a = s.present(DOC(71), RANKING);
    const b = s.present(DOC(72), IDLE);
    s.track(DOC(71), TRACK);
    s.track(DOC(72), TRACK);
    const atA = s.eval(DOC(71), LAST_T, { rows: { places: ['rank'] } });
    const atB = s.eval(DOC(72), LAST_T, { rows: { places: ['rank'] } });
    const r = runShow(binOf(), scenario(temp(), [DOC(71), DOC(72)], s.calls), 'AC7 the 5,000-row sets');
    presented(r[a]!, `AC7 ${BUDGET_ROWS} rows matched by q`);
    presented(r[b]!, `AC7 ${BUDGET_ROWS} rows matched by a query with no entry`);
    const last = QUERIES.at(-1)!;
    const drawn = rowsOf(r[atA]!, 'places', 'AC7 the ranked set at the last entry');
    const failures: string[] = [];
    if (drawn.length === 0) failures.push(`the last entry, ${JSON.stringify(last)}, draws no row, so nothing was ranked`);
    for (const row of drawn) {
      const p = typeof row.key === 'number' ? ROWS.names[row.key - 1] : undefined;
      if (!p || !holds(p, last)) failures.push(`row ${show(row.key)} draws for ${JSON.stringify(last)}, which none of its three columns holds`);
    }
    const idle = rowsOf(r[atB]!, 'places', 'AC7 the idle set at the last entry');
    if (idle.length) failures.push(`the set whose query has no entry draws ${idle.length} rows, where empty: none draws none`);
    none(failures, 'AC7 what is timed is a ranking');

    const release = binOf('release');
    const bench = await import(join(REPO, 'scripts', 'benchmark.mjs')) as Benchmark;
    const perEntry = (): number => (playEntries(release, RANKING, 'AC7 timed: ranked') - playEntries(release, IDLE, 'AC7 timed: idle')) / BUDGET_ENTRIES;
    perEntry();
    const runs: number[] = []; const loads: Load[] = [];
    for (let k = 0; k < RUNS; k++) { const start = loadavg()[0]!; runs.push(perEntry()); loads.push({ start, end: loadavg()[0]! }); }
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: bench.fingerprint(), loads });
    const reading = `per entry ${runs.map((x) => x.toFixed(3)).join(', ')} ms against ${LIMIT_MS} ms; one-minute loads ${show(loads.map((l) => [+l.start.toFixed(2), +l.end.toFixed(2)]))} on ${availableParallelism()} cores`;
    console.log(`${AC[7]} ${reading}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`);
    if (verdict.status === 'FAIL') expect.fail(`${AC[7]} FAIL: ${reading}: ${verdict.reason ?? ''}`);
    if (verdict.status !== 'PASS') inconclusive(`${reading}: ${verdict.reason ?? verdict.status}`);
  }, TIMEOUT);
});
