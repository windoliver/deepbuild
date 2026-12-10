import { describe, expect, it } from 'vitest';
import { AWAKE, QUIET_STEPS, STEADY_FROM, floorDoc, quiet } from './fixtures.ts';
import { AC, FULL, TIMEOUT, inconclusive, machineReading, none, p95, playMatch, rowsFailing, useBuilds, useChildren, useTemp, worldRows, type Copy4039 } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const SAVE_P95_MS = 0.15;
const STEADY_STEPS = QUIET_STEPS - STEADY_FROM;
const document = floorDoc();

const steadyRows = (c: Copy4039): ReturnType<typeof worldRows> => worldRows(c).filter((r) => r.step >= STEADY_FROM && r.step < QUIET_STEPS);

function restingFailures(c: Copy4039): string[] {
  const what = `AC1 copy ${c.player}`;
  const f = rowsFailing(c, what);
  if (f.length) return f;
  const steady = steadyRows(c);
  const steps = new Set(steady.map((r) => r.step)).size;
  if (steps < STEADY_STEPS) f.push(`${what}: physics rollback checkpoints at only ${steps} of the ${STEADY_STEPS} match steps from ${STEADY_FROM}`);
  for (const r of steady) {
    if (r.activeBodies !== AWAKE || r.stateChanges !== 0) f.push(`${what}: the checkpoint at step ${r.step} records ${r.activeBodies} active bodies and ${r.stateChanges} wake or sleep changes, not ${AWAKE} and 0, so the 3,800 cubes on the floor aren't all asleep`);
    if (f.length > 10) break;
  }
  return f;
}

describe(`${AC[1]} filtered rollback checkpoints of a 4,000-body world with 3,800 bodies asleep in contact on a floor`, () => {
  it(`${AC[1]} a filtered checkpoint of 3,800 sleeping bodies resting in contact on a floor and 200 awake saves in under 0.15 ms at the 95th percentile on a reference Mac, its reading recorded with the machine's load`, async () => {
    const copies = await playMatch(builds.show(), temp(), 'AC1 filtered checkpoints at rest', { document, steps: QUIET_STEPS, plays: quiet() });
    none(copies.flatMap(restingFailures), 'the world at rest: 200 bodies awake and no wake or sleep change in each steady checkpoint');
    const saves = copies.flatMap((c) => steadyRows(c).map((r) => r.saveMs));
    expect(saves.length, `both copies save a physics checkpoint at each of the ${STEADY_STEPS} steady match steps`).toBeGreaterThanOrEqual(2 * STEADY_STEPS);
    expect(saves.every((ms) => ms > 0), 'every save reports the time it took').toBe(true);
    const reading = { reading: `${AC[1]} physics rollback checkpoint save, resting contacts`, p95_ms: p95(saves), saves: saves.length, ...machineReading() };
    console.log(JSON.stringify(reading));
    if (reading.p95_ms < SAVE_P95_MS) return;
    if (reading.machine !== 'a reference Mac' || reading.load1 > reading.cores) inconclusive(`the save p95 reads ${reading.p95_ms} ms, not under ${SAVE_P95_MS} ms, on ${reading.machine} with a 1-minute load of ${reading.load1} on ${reading.cores} cores`);
    expect(reading.p95_ms, `the save p95 on a reference Mac with a 1-minute load of ${reading.load1} on ${reading.cores} cores`).toBeLessThan(SAVE_P95_MS);
  }, TIMEOUT);
});
