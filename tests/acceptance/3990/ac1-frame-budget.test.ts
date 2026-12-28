import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIST_CENTRE, scrollDoc, scrollOf } from './criteria.ts';
import {
  AC, DOC, REPO, Script, TIMEOUT, binOf, inconclusive, num, obj, prebuild, presented, runShow, scenario, scopeView, show, toPanel, useTemp,
  type JsonObject, type Pt, type View,
} from './helpers.ts';

prebuild();
const temp = useTemp();

interface Bench {
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; loads: { start: number; end: number }[]; idle: (number | null)[] }) => JsonObject;
}

const LIMIT_MS = 2;
const D = DOC(4);
const ROW_9993: Pt = [200, 134];

function frameMs(bin: string, view: View, what: string): number {
  const s = new Script();
  s.present(D, scrollDoc());
  s.wheel(toPanel(view, LIST_CENTRE), [0, 1_000_000]);
  const at = toPanel(view, ROW_9993);
  s.input({ type: 'down', pos: at }, 200, true);
  s.input({ type: 'up', pos: at }, 60, true);
  const timed = s.input({ type: 'down', pos: at }, 200, true);
  s.input({ type: 'up', pos: at }, 60, true);
  const r = runShow(bin, scenario(temp(), D, s.calls), what);
  presented(r[0]!, what);
  expect(scrollOf(r[timed]!, `${what}: the timed press`).focus, `${what}: the timed press at the bottom meets row 9993`).toBe(9993);
  const timings = obj(r[timed]!['timings'], `${what}: the timed press's timings`);
  return num(timings['ui.draw'], `${what}: timings["ui.draw"]`) + num(timings['ui.hit'], `${what}: timings["ui.hit"]`);
}

describe(`${AC[1]} the frame budget of a ui.scroll@1 of 10,000 rows`, () => {
  it(`${AC[1]} one frame's ui.draw plus ui.hit at 10,000 rows takes under 2 ms, one reading recorded with the load`, async () => {
    const bin = binOf();
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
    const view = scopeView(bin, temp(), D, scrollDoc(), 'the list');
    frameMs(bin, view, 'the warm-up run');
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    const idle: (number | null)[] = [];
    for (let k = 1; k <= 5; k++) {
      const start = loadavg()[0]!;
      const mark = bench.idleMark();
      runs.push(frameMs(bin, view, `run ${k}`));
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: loadavg()[0]! });
    }
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: bench.fingerprint(), loads, idle });
    const reading = `ui.draw + ui.hit per frame at 10,000 rows (debug build): ${runs.map((x) => x.toFixed(4)).join(', ')} ms against ${LIMIT_MS}; one-minute load ${show(loads)}; idle cores in thousandths ${show(idle)}`;
    console.log(`#3990 AC1 ${String(verdict['status'])}: ${reading}${verdict['reason'] ? `: ${String(verdict['reason'])}` : ''}`);
    expect(verdict['status'], `${reading}: ${String(verdict['reason'] ?? '')}`).not.toBe('FAIL');
    if (verdict['status'] !== 'PASS') inconclusive(`${String(verdict['status'])}: ${reading}: ${String(verdict['reason'] ?? '')}`);
  }, 4 * TIMEOUT);
});
