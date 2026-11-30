import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, REPO, TIMEOUT, asset, failsNaming, inconclusive, int, mediaMixCall, mixOf, none, once, obj, prebuild, runShow, runShowTimed, secs, useTemp,
  type ShowPlanted,
} from './helpers.ts';
import { CROWD, CROWD_SECONDS, TRACK_B, crowdDoc, crowdTone, firstFixture, trackNoise } from './fixtures.ts';

prebuild(['deep-show']);
const temp = useTemp();

const TAG = AC[8].split(' ')[1]!;
const EACH_BLOCK = 'spawn_requantizes_each_block';
const TWO_PERCENT_OF_ONE_CORE_MS = 0.02 * CROWD_SECONDS * 1000;
const MIB = 1024 * 1024;

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  validateBudgets(current: unknown, base: unknown): void;
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[] }): Judged;
}
const benchmark = () => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Benchmark>;

function gridLineFailures(planted?: ShowPlanted): string[] {
  const what = `media_mix of the first fixture, whose Spawn b is quantized${planted ? ` (planted ${planted})` : ''}`;
  const evidence = temp();
  const doc = firstFixture(asset(evidence, trackNoise('a', 12)), asset(evidence, trackNoise('b', 12)));
  const spans = [7, 8].map((seconds) => [{ from: 0, to: secs(seconds) }]);
  const replies = runShow(evidence, spans.map((span) => mediaMixCall(doc, span)), what, planted);
  const [short, long] = replies.map((r, i) => {
    const spawns = obj(mixOf(r, spans[i]!, what).raw['spawns'], `${what}: mix.spawns (each Spawn's planning report)`);
    return int(obj(spawns[TRACK_B], `${what}: mix.spawns.${TRACK_B}`)['grid_lines'], `${what}: mix.spawns.${TRACK_B}.grid_lines (the grid lines computed for its voices)`);
  });
  return short === 1 && long === 1 ? [] : [`${what}: spawn ${TRACK_B} computed ${short} grid lines over the 2,625 blocks of 7 s and ${long} over the 3,000 blocks of 8 s, not 1 in each, one for its one voice at planning`];
}

const ownPlanning = once(() => gridLineFailures());

describe(`${AC[8]} budgets: quantized planning adds no work per block, and what 48 voices with air add is read against 2% of one core`, () => {
  it(`${AC[8]} the perf lane holds a task whose criteria name ${TAG}, and its budgets are valid against the merge base's`, async () => {
    const { validateBudgets } = await benchmark();
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as { tasks: { id: string; criteria?: string[] }[] };
    expect(current.tasks.filter((t) => t.criteria?.includes(TAG)).length, `benchmarks/budgets.json has a task whose criteria name ${TAG}, the comparison of a quantized Spawn's planning with the merge base`).toBeGreaterThan(0);
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
    validateBudgets(current, JSON.parse(execFileSync('git', ['show', `${base}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB })));
  }, TIMEOUT);

  it(`${AC[8]} a quantized Spawn computes one grid line a voice at planning, the same over 7 s and over 8 s of blocks`, () => {
    none(ownPlanning(), 'the grid line count doesn\'t grow with the blocks played');
  }, TIMEOUT);

  it(`${AC[8]} a planted Spawn that recomputes its grid line each block (${EACH_BLOCK}) adds work and fails, naming the Spawn`, () => {
    none(ownPlanning(), 'the Spawn\'s own planning passes');
    failsNaming(gridLineFailures(EACH_BLOCK), /spawn b computed \d+ grid lines/, `the scenario's planted ${EACH_BLOCK}`);
  }, TIMEOUT);

  it(`${AC[8]} on the reference Mac the time 48 voices with air add over 10 s at 48 kHz is recorded against 200 ms, 2% of one core (five readings after a warm-up)`, async () => {
    const evidence = temp();
    const sound = asset(evidence, crowdTone());
    const tenSeconds = [{ from: 0, to: secs(CROWD_SECONDS) }];
    const played = (air: boolean): { ms: number; sha256: string; voices: number } => {
      const what = `media_mix of ${CROWD} voices 10 m to 60 m away for 10 s, ${air ? 'with air at its defaults' : 'without air'}`;
      const { replies, ms } = runShowTimed(evidence, [mediaMixCall(crowdDoc(sound.sha, air), tenSeconds)], what);
      const mix = mixOf(replies[0]!, tenSeconds, what);
      return { ms, sha256: mix.segments[0]!.sha256, voices: mix.voices.length };
    };
    const runs: number[] = [];
    const loads: Load[] = [];
    for (let r = 0; r < 6; r++) {
      const start = loadavg()[0]!;
      const [withAir, without] = [played(true), played(false)];
      expect([withAir.voices, without.voices], `each side plays its ${CROWD} voices`).toEqual([CROWD, CROWD]);
      expect(withAir.sha256, 'air changes what the 48 voices sound like, so the side timed with air runs its filters and sends').not.toBe(without.sha256);
      if (r > 0) { runs.push(Math.max(0, withAir.ms - without.ms)); loads.push({ start, end: loadavg()[0]! }); }
    }
    const { fingerprint, judgeLimit } = await benchmark();
    const machine = fingerprint();
    const readable = judgeLimit({ limit: Number.MAX_SAFE_INTEGER, runs, fingerprint: machine, loads });
    const against = judgeLimit({ limit: TWO_PERCENT_OF_ONE_CORE_MS, runs, fingerprint: machine, loads });
    const median = [...runs].sort((x, y) => x - y)[2]!;
    const reading = `${CROWD} voices with air add ${runs.map((ms) => ms.toFixed(0)).join(', ')} ms to 10 s at 48 kHz on this suite's debug build: a median of ${median.toFixed(0)} ms, ${(median / (CROWD_SECONDS * 10)).toFixed(1)}% of one core, against the estimate of 2% (${TWO_PERCENT_OF_ONE_CORE_MS} ms); loads ${loads.map((l) => `${l.start.toFixed(1)} to ${l.end.toFixed(1)}`).join(', ')} on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}`;
    console.log(`${AC[8]} reading: ${reading}; against the estimate: ${against.status}`);
    expect(readable.status, reading).not.toBe('BLOCKED');
    if (readable.status !== 'PASS') inconclusive(`${reading}: ${readable.reason ?? readable.status}`);
  }, TIMEOUT);
});
