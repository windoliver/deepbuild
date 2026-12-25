import { describe, expect, it } from 'vitest';
import { AC, FIT_KIND, TIMEOUT, fitWorld, launchAsk, openHub, prebuild, rampAsk, withinBudget } from './helpers.ts';

prebuild();

describe(`${AC[7]} what a fit costs`, () => {
  it(`${AC[7]} the launch's fit takes under 5 s and the ramp's under 60 s, in a process of the job's own`, async () => {
    const hub = await openHub();
    const kind = hub.host['jobs']().find((k: { kind: string }) => k.kind === FIT_KIND);
    expect(kind?.tools[0].descriptor.run).toEqual({ dir: expect.any(String), entry: expect.any(String) });
    const launch = await fitWorld(hub, launchAsk());
    const launchBudget = withinBudget(launch.ms, 5_000);
    const ramp = await fitWorld(hub, rampAsk());
    const rampBudget = withinBudget(ramp.ms, 60_000);
    expect([launch.fit.stop, ramp.fit.stop]).toEqual(['met', 'met']);
    expect([launchBudget.status, rampBudget.status], `launch ${launchBudget.why}; ramp ${rampBudget.why}`).toEqual(['PASS', 'PASS']);
  }, TIMEOUT);
});
