import { availableParallelism, cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import { catalogue, fixtures, validate } from '../../../packages/contracts/src/index.ts';
import type { JsonValue } from '../../../packages/contracts/src/index.ts';
import { REPO } from '../311/helpers.ts';

const AC12 = '#311 AC12 #311.5a2a5cc9';
const LIMIT_US = 20;
const RUNS = 5;
const ROUNDS = 6000;
const SHORTEST_COUNTED_RUN_MS = 100;

const KINDS = [
  'user.ask', 'session.child_started', 'task.created', 'worktree.created', 'worktree.removed', 'doc.patched',
  'claim.made', 'tool.before', 'verdict.made', 'verdict.stale', 'definition.locked', 'definition.revised',
  'decision.created', 'decision.applied', 'ask.created', 'ask.answered', 'ask.defaulted',
] as const;

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; margin?: number; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Judged;
}
const benchmark = () => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
const oneMinuteLoad = (): number => loadavg()[0]!;

interface CoreTicks { idle: number; all: number }
interface CounterReading { cores: CoreTicks[]; atNs: bigint }

function readCounters(): CounterReading {
  const cores = cpus().map(({ times }) => ({ idle: times.idle, all: times.user + times.nice + times.sys + times.irq + times.idle }));
  return { cores, atNs: process.hrtime.bigint() };
}

function coresIdleBetween(start: CounterReading, end: CounterReading): number | null {
  if (start.cores.length === 0 || end.cores.length !== start.cores.length) return null;
  if (Number(end.atNs - start.atNs) / 1e6 < SHORTEST_COUNTED_RUN_MS) return null;
  const share = start.cores.reduce((sum, first, k) => {
    const all = end.cores[k]!.all - first.all;
    return sum + (all > 0 ? (end.cores[k]!.idle - first.idle) / all : 0);
  }, 0);
  return Math.round(1000 * share);
}

interface Call { schema: string; value: JsonValue }

function events(): { kind: string; schema: string; values: JsonValue[] }[] {
  const entries = catalogue();
  return KINDS.map((kind) => {
    const versions = entries.filter((e) => e.kind === kind).sort((a, b) => b.version - a.version);
    expect(versions.length, `FAIL event kind ${kind} is not in the catalogue`).toBeGreaterThan(0);
    const schema = versions[0]!.schema;
    const values = fixtures(schema);
    expect(values.length, `FAIL ${schema} has no valid fixture to time`).toBeGreaterThan(0);
    return { kind, schema, values };
  });
}

const calls = (all: ReturnType<typeof events>): Call[] =>
  Array.from({ length: ROUNDS }, (_, r) => all.map(({ schema, values }) => ({ schema, value: structuredClone(values[r % values.length]!) }))).flat();

function timed(run: readonly Call[]): { us: number[]; refused: string[] } {
  const us = new Array<number>(run.length);
  const refused: string[] = [];
  for (let i = 0; i < run.length; i++) {
    const { schema, value } = run[i]!;
    const start = process.hrtime.bigint();
    const result = validate(schema, value);
    const end = process.hrtime.bigint();
    us[i] = Number(end - start) / 1000;
    if (result?.ok !== true) refused.push(`${schema}: ${JSON.stringify(result)}`);
  }
  return { us, refused };
}

function percentile(values: readonly number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]!;
}

const fixed = (xs: readonly number[]): string => `[${xs.map((x) => x.toFixed(2)).join(', ')}]`;

describe(`${AC12} budgets on the reference Mac in the local preflight`, () => {
  it(`${AC12} validating an event against its schema takes under 20 µs at p95`, async (ctx: TestContext) => {
    const { fingerprint, judgeLimit } = await benchmark();
    const before = fingerprint();
    const all = events();
    for (const { schema, values } of all) {
      for (const value of values) {
        const result = validate(schema, structuredClone(value));
        expect(result?.ok, `FAIL ${schema} refuses its own valid fixture, so its time can't be read: ${JSON.stringify(result)}`).toBe(true);
      }
    }

    const warm = timed(calls(all));
    expect(warm.refused, `FAIL the warm-up had refused calls`).toEqual([]);
    const p95s: number[] = [];
    const p50s: number[] = [];
    const maxes: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let r = 0; r < RUNS; r++) {
      const run = calls(all);
      const start = oneMinuteLoad();
      const countersAtStart = readCounters();
      const { us, refused } = timed(run);
      const countersAtEnd = readCounters();
      loads.push({ start, end: oneMinuteLoad() });
      idle.push(coresIdleBetween(countersAtStart, countersAtEnd));
      expect(refused, `FAIL run ${r + 1} had refused calls, which would count as fast`).toEqual([]);
      expect(us.length, `FAIL run ${r + 1} timed every call`).toBe(run.length);
      p95s.push(percentile(us, 0.95));
      p50s.push(percentile(us, 0.5));
      maxes.push(Math.max(...us));
      const ms = Number(countersAtEnd.atNs - countersAtStart.atNs) / 1e6;
      console.log(`${AC12} run ${r + 1}: p95 ${p95s[r]!.toFixed(2)} µs (p50 ${p50s[r]!.toFixed(2)}, max ${maxes[r]!.toFixed(2)}) over ${us.length} validations in ${ms.toFixed(0)} ms; cores idle ${idle[r] === null ? 'unread' : (idle[r]! / 1000).toFixed(2)}; 1-minute load ${loads[r]!.start.toFixed(1)} at its start, ${loads[r]!.end.toFixed(1)} at its end`);
    }
    const after = fingerprint();

    const kinds = all.map(({ schema, values }) => `${schema}×${values.length}`).join(' ');
    console.log(`${AC12} ${String(before.model)} ${String(before.chip)} ${String(before.memoryBytes)} B, macOS ${String(before.macosBuild)}, power ${String(before.power)}, Low Power Mode ${String(before.lowPowerMode)}, thermal ${String(before.thermalState)} (after: ${String(after.power)}, ${String(after.lowPowerMode)}, ${String(after.thermalState)}); ${availableParallelism()} cores`);
    console.log(`${AC12} schemas×fixtures: ${kinds}`);
    console.log(`${AC12} p95 per run ${fixed(p95s)} µs against ${LIMIT_US} µs; p50 ${fixed(p50s)}; max ${fixed(maxes)}; idle ${JSON.stringify(idle)}; loads ${JSON.stringify(loads)}`);

    const judged = [before, after].map((machine) => judgeLimit({ limit: LIMIT_US, runs: p95s, fingerprint: machine, loads, idle }));
    for (const j of judged) console.log(`${AC12} ${j.status}${j.reason ? ` (${j.reason})` : ''}`);
    for (const j of judged) if (j.status === 'BLOCKED') throw Error(`BLOCKED ${j.reason}`);
    const inconclusive = judged.find((j) => j.status === 'INCONCLUSIVE');
    if (inconclusive) { ctx.skip(`INCONCLUSIVE ${inconclusive.reason}; p95 per run ${fixed(p95s)} µs`); return; }
    for (const j of judged) expect(j.status, `FAIL all five p95s ${fixed(p95s)} µs are over ${LIMIT_US} µs by more than the ${((j.margin ?? 0) * 100).toFixed(1)}% margin`).not.toBe('FAIL');
    expect(judged.map((j) => j.status)).toEqual(['PASS', 'PASS']);
  }, 300_000);
});
