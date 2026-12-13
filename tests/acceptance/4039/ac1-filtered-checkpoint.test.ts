import { describe, expect, it } from 'vitest';
import { ACTIVE, QUIET_STEPS, STEADY_FROM, quiet, yardDoc } from './fixtures.ts';
import { AC, FULL, TIMEOUT, inconclusive, machineReading, none, once, p95, playMatch, rowsFailing, useBuilds, useChildren, useTemp, worldRows, type Copy4039 } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const MOST_SHARE = 0.2;
const SAVE_P95_MS = 0.15;
const STEADY_STEPS = QUIET_STEPS - STEADY_FROM;
const document = yardDoc();
const runs = once(async () => ({
  filtered: await playMatch(builds.show(), temp(), 'AC1 filtered checkpoints', { document, steps: QUIET_STEPS, plays: quiet() }),
  full: await playMatch(builds.show(), temp(), 'AC1 full-world checkpoints', { document, steps: QUIET_STEPS, plays: quiet(), ring: 'full' }),
}));

const steadyRows = (c: Copy4039): ReturnType<typeof worldRows> => worldRows(c).filter((r) => r.step >= STEADY_FROM && r.step < QUIET_STEPS);

function sizeFailures(filtered: Copy4039, full: Copy4039): string[] {
  const what = `AC1 copy ${filtered.player}`;
  const f = [...rowsFailing(filtered, `${what}, filtered`), ...rowsFailing(full, `${what}, ring full`)];
  if (f.length) return f;
  const whole = new Map(steadyRows(full).map((r) => [r.step, r.bytes]));
  const steady = steadyRows(filtered);
  if (new Set(steady.map((r) => r.step)).size < STEADY_STEPS) f.push(`${what}: physics rollback checkpoints at only ${new Set(steady.map((r) => r.step)).size} of the ${STEADY_STEPS} match steps from ${STEADY_FROM}`);
  for (const r of steady) {
    const w = whole.get(r.step);
    if (r.activeBodies !== ACTIVE || r.stateChanges !== 0) f.push(`${what}: the checkpoint at step ${r.step} records ${r.activeBodies} active bodies and ${r.stateChanges} wake or sleep changes, not ${ACTIVE} and 0, while only the ${ACTIVE} spinners move`);
    else if (w === undefined || !(w > 0)) f.push(`${what}: the full-world run gives no snapshot size at step ${r.step}`);
    else if (!(r.bytes > 0 && r.bytes <= MOST_SHARE * w)) f.push(`${what}: the checkpoint at step ${r.step} takes ${r.bytes} bytes, ${((100 * r.bytes) / w).toFixed(1)}% of the full-world snapshot's ${w}, not above 0 and at most ${MOST_SHARE * 100}%`);
    if (f.length > 10) break;
  }
  return f;
}

describe(`${AC[1]} filtered rollback checkpoints of a 4,000-body world with 200 bodies active`, () => {
  it(`${AC[1]} each per-step physics rollback checkpoint is at most 20% of the full-world snapshot at the same step while 200 bodies are active and 3,800 are static or asleep`, async () => {
    const { filtered, full } = await runs();
    none(filtered.flatMap((c, i) => sizeFailures(c, full[i]!)), 'per-step checkpoints at most a fifth of the full-world snapshot');
  }, TIMEOUT);

  it(`${AC[1]} a filtered checkpoint of that world saves in under 0.15 ms at the 95th percentile on a reference Mac, its reading recorded with the machine's load`, async () => {
    const { filtered } = await runs();
    none(filtered.flatMap((c) => rowsFailing(c, `AC1 copy ${c.player}`)), 'the save times');
    const saves = filtered.flatMap((c) => steadyRows(c).map((r) => r.saveMs));
    expect(saves.length, `both copies save a physics checkpoint at each of the ${STEADY_STEPS} steady match steps`).toBeGreaterThanOrEqual(2 * STEADY_STEPS);
    expect(saves.every((ms) => ms > 0), 'every save reports the time it took').toBe(true);
    const reading = { reading: `${AC[1]} physics rollback checkpoint save`, p95_ms: p95(saves), saves: saves.length, ...machineReading() };
    console.log(JSON.stringify(reading));
    if (reading.p95_ms < SAVE_P95_MS) return;
    if (reading.machine !== 'a reference Mac' || reading.load1 > reading.cores) inconclusive(`the save p95 reads ${reading.p95_ms} ms, not under ${SAVE_P95_MS} ms, on ${reading.machine} with a 1-minute load of ${reading.load1} on ${reading.cores} cores`);
    expect(reading.p95_ms, `the save p95 on a reference Mac with a 1-minute load of ${reading.load1} on ${reading.cores} cores`).toBeLessThan(SAVE_P95_MS);
  }, TIMEOUT);
});
