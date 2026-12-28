import { loadavg } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { REPO, ID, builtLogic, ended, playedMatch, seekLine, seekPass, tilde, type Landed, type Played } from './helpers.ts';

const LIMIT_MS = 2000;
const RUNS = 5;

interface Verdict { status: string; reason?: string; margin?: number }
interface Bench {
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Verdict;
}

let played: Played | undefined;

beforeAll(async () => {
  played = await playedMatch(await builtLogic());
}, 1_800_000);

afterAll(async () => {
  await ended(played);
}, 120_000);

const slowestOf = (seeks: Landed[]): Landed => seeks.reduce((a, s) => (s.ms > a.ms ? s : a));

it(`${ID} each of 20 seeded seeks into the recorded 72,000-step 300-unit match at 30 Hz lands within 2 s on the reference Mac, judged on five runs of the 20 after a warm-up`, async (ctx) => {
  const p = played!;
  const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
  await seekPass(p);
  const runs: { seeks: Landed[]; idle: number | null; load: { start: number; end: number } }[] = [];
  for (let n = 1; n <= RUNS; n++) {
    const start = loadavg()[0]!;
    const mark = bench.idleMark();
    const seeks = await seekPass(p);
    const idle = bench.idleSince(mark);
    runs.push({ seeks, idle, load: { start, end: loadavg()[0]! } });
  }
  expect(runs.flatMap((r, k) => r.seeks.filter((s) => s.reply['ok'] !== true || s.reply['to'] !== s.to).map((s) => `run ${k + 1}: seek ${s.n} to step ${s.to}: ${tilde(JSON.stringify(s.reply)).slice(0, 600)}`)),
    'every seek of every run is answered at its step').toEqual([]);
  const slowest = runs.map((r) => slowestOf(r.seeks));
  const machine = bench.fingerprint();
  const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs: slowest.map((s) => s.ms), fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
  const over = runs.flatMap((r, k) => r.seeks.filter((s) => s.ms > LIMIT_MS).map((s) => `run ${k + 1}: ${seekLine(s)}`));
  const said = [
    `${ID} ${verdict.status}, limit ${LIMIT_MS} ms a seek`,
    `the slowest seek of each run: ${slowest.map((s, k) => `run ${k + 1}: ${seekLine(s)}`).join('; ')}`,
    `idle cores over each run, in thousandths: ${JSON.stringify(runs.map((r) => r.idle))}`,
    `one-minute load at each run's start and end: ${JSON.stringify(runs.map((r) => [Number(r.load.start.toFixed(1)), Number(r.load.end.toFixed(1))]))}`,
    `machine: ${String(machine['model'])}, ${String(machine['chip'])}, power ${String(machine['power'])}, thermal ${String(machine['thermalState'])}`,
    `seeks past 2 s: ${over.length ? over.join('; ') : 'none'}`,
    verdict.reason ?? '',
  ].join('\n  ');
  console.log(tilde(said));
  if (verdict.status === 'INCONCLUSIVE') return ctx.skip(`INCONCLUSIVE: ${tilde(verdict.reason ?? '')}; this is not a pass`);
  expect(verdict.status, tilde(said)).toBe('PASS');
}, 1_800_000);
