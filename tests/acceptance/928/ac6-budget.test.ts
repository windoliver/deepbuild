import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, REPO, TIMEOUT, asset, benchmark, blocked, fiveAfterWarmUp, inconclusive, judgeReadings, mediaMixCall, mixOf, prebuildShow, runShowTimed, secs, tone, useTemp,
  type ShowPlanted,
} from './helpers.ts';
import { CROWD, CROWD_BLOCKS, CROWD_SECONDS, crowdDoc } from './fixtures.ts';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

prebuildShow();
const temp = useTemp();

const TAG = AC[6].split(' ')[1]!;
const LIMIT_MS_A_BLOCK = 0.5;
const EACH_SAMPLE = 'doppler_and_zones_each_sample';

async function addedPerBlock(planted?: ShowPlanted): Promise<{ status: string; reading: string }> {
  const evidence = temp();
  const sha = asset(evidence, tone(440, CROWD_SECONDS * 48_000, 0.01));
  const ten = [{ from: 0, to: secs(CROWD_SECONDS) }];
  const played = (spatial: boolean): { ms: number; sha256: string; voices: number } => {
    const what = `media_mix of ${CROWD} voices for 10 s, ${spatial ? 'with doppler and four zones' : 'without doppler or zones'}${planted ? ` (planted ${planted})` : ''}`;
    const { replies, ms } = runShowTimed(evidence, [mediaMixCall(crowdDoc(sha, spatial), ten)], what, planted);
    const mix = mixOf(replies[0]!, ten, what);
    const voices = Array.isArray(mix.raw['voices']) ? mix.raw['voices'].length : 0;
    return { ms, sha256: mix.segments[0]!.sha256, voices };
  };
  const readings = await fiveAfterWarmUp(() => {
    const [on, off] = [played(true), played(false)];
    expect([on.voices, off.voices], `each side plays its ${CROWD} voices`).toEqual([CROWD, CROWD]);
    expect(on.sha256, 'doppler and zones change what the voices sound like, so the timed side does their work').not.toBe(off.sha256);
    return Math.max(0, on.ms - off.ms) / CROWD_BLOCKS;
  });
  const { judged, machine } = await judgeReadings(LIMIT_MS_A_BLOCK, readings);
  const reading = `${CROWD} voices with doppler and four zones add ${readings.runs.map((ms) => ms.toFixed(4)).join(', ')} ms a block over ${CROWD_BLOCKS} blocks${planted ? ` (planted ${planted})` : ''}, against ${LIMIT_MS_A_BLOCK} ms; loads ${readings.loads.map((l) => `${l.start.toFixed(1)} to ${l.end.toFixed(1)}`).join(', ')} on ${String(machine['model'])}: ${judged.status}${judged.reason ? `, ${judged.reason}` : ''}`;
  console.log(`${AC[6]} reading: ${reading}`);
  return { status: judged.status, reading };
}

describe(`${AC[6]} budget: 32 voices with doppler and four zones add under 0.5 ms of audio-thread time a block`, () => {
  it(`${AC[6]} the perf lane holds a task whose criteria name ${TAG}, so the scheduled budget window measures it against the merge base, and its budgets are valid against the merge base's`, async () => {
    const { validateBudgets } = await benchmark();
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: { id: string; criteria?: string[] }[] };
    expect(current.tasks.filter((t) => t.criteria?.includes(TAG)).length, `benchmarks/budgets.json has a task whose criteria name ${TAG}`).toBeGreaterThan(0);
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
    validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)));
  }, TIMEOUT);

  it(`${AC[6]} on a reference Mac the time 32 voices with doppler and four zones add is under 0.5 ms a block, five readings after a warm-up`, async () => {
    const { status, reading } = await addedPerBlock();
    if (status === 'BLOCKED') blocked(reading);
    if (status === 'INCONCLUSIVE') inconclusive(reading);
    expect(status, reading).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[6]} a planted build that does the doppler and zone work every sample (${EACH_SAMPLE}) reads over 0.5 ms a block and fails`, async () => {
    const { status, reading } = await addedPerBlock(EACH_SAMPLE);
    if (status === 'BLOCKED') blocked(reading);
    if (status === 'INCONCLUSIVE') inconclusive(reading);
    expect(status, reading).toBe('FAIL');
  }, TIMEOUT);
});
