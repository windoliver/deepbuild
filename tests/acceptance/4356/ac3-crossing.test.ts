import { describe, expect, it } from 'vitest';
import {
  AC, FLICKS, LEVEL, RAMP_CROSSING_S, STEP_FLICKS, TIMEOUT, bakeCall, bakedOrWhy, fmt, physics, prebuild, rampWorld, scalarAt, seriesOf,
  stepAt, type JsonObject, type Planted,
} from './helpers.ts';

prebuild(['shipped']);

const ID = AC[3];
const END = stepAt(2.5);

function interpolatedFlick(series: number[]): number | null {
  for (let k = 1; k < series.length; k++) {
    const [r0, r1] = [series[k - 1]!, series[k]!];
    if (r0 < LEVEL && r1 >= LEVEL) return (k - 1) * STEP_FLICKS + Math.floor(((LEVEL - r0) / (r1 - r0)) * STEP_FLICKS);
  }
  return null;
}

function crossingFailures(planted?: Planted): string[] {
  const [reply] = physics([bakeCall(rampWorld(), END)], planted);
  const why = bakedOrWhy(reply);
  if (why) return [`rate: ${why}`];
  const s = seriesOf(reply!, 'rate');
  if (typeof s === 'string') return [`rate: ${s}`];
  const speeds = s.map(scalarAt);
  const want = interpolatedFlick(speeds);
  if (want === null) return [`rate: joint_velocity never rises through ${LEVEL} deg/s in 2.5 s`];
  const rows = (Array.isArray(reply!['occurrences']) ? reply!['occurrences'] : []) as JsonObject[];
  const crossings = rows.filter((r) => r['kind'] === 'crossing' && r['output'] === 'rate' && r['level'] === LEVEL);
  const listed = JSON.stringify(crossings).slice(0, 600);
  if (crossings.length !== 1) return [`rate: ${crossings.length} crossing occurrences at level ${LEVEL}, not one: ${listed}`];
  const row = crossings[0]!;
  const out: string[] = [];
  if (row['direction'] !== 1) out.push(`rate: the crossing's direction is ${JSON.stringify(row['direction'])}, not 1`);
  const t = row['t'];
  if (!(typeof t === 'number' && Math.abs(t - want) <= 1)) out.push(`rate: the crossing's t is ${JSON.stringify(t)} flicks, not the step-interpolated flick ${want} (within 1 flick)`);
  if (!(Math.abs(want / FLICKS - RAMP_CROSSING_S) <= 1 / 120)) out.push(`rate: the speed crosses ${LEVEL} deg/s at ${fmt(want / FLICKS)} s, not within one step of ${fmt(RAMP_CROSSING_S)} s`);
  return out;
}

describe(`${ID} crossings watch joint_velocity`, () => {
  it(`${ID} a joint_velocity output with crossings: [45] on a hinge spinning up from 0 to 90 deg/s writes one crossing occurrence, direction 1, at the step-interpolated flick where its speed crosses 45 deg/s`, () => {
    const failures = crossingFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: joint_velocity_crossing_at_step) a backend writing the crossing at the flick of the step it ends in fails the step-interpolated flick`, () => {
    const failures = crossingFailures('joint_velocity_crossing_at_step');
    expect(failures.some((f) => f.startsWith("rate: the crossing's t is")), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
