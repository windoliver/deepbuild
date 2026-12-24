import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, checkPatch, fitWorld, launchAsk, openHub, prebuild } from './helpers.ts';
import { LAUNCH_SPEED } from './worlds.ts';

prebuild();

describe(`${AC[6]} the job answers a patch and writes nothing`, () => {
  it(`${AC[6]} the fit writes no document, and its patch names only the paths in params and passes the patch's check`, async () => {
    const hub = await openHub();
    const ran = await fitWorld(hub, launchAsk());
    expect(ran.fit.patch.map((op) => [op.op, op.path])).toEqual([['set', LAUNCH_SPEED]]);
    expect(hub.writes).toEqual([]);
    const checkRun = await checkPatch(hub, ran);
    expect(checkRun['outcome'], JSON.stringify(checkRun['failures'])).toBe('passed');
  }, TIMEOUT);

  it(`${AC[6]} a planted job whose patch also moves a body it wasn't given is refused when the patch is checked, naming the path`, async () => {
    const hub = await openHub();
    const ran = await fitWorld(hub, launchAsk({ plant: 'moves-another-body' }));
    const strays = ran.fit.patch.map((op) => op.path).filter((path) => path !== LAUNCH_SPEED);
    expect(strays).toEqual(['bodies/idle/pose/pos/0']);
    const checkRun = await checkPatch(hub, ran);
    expect(checkRun['outcome']).toBe('failed');
    expect((checkRun['failures'] as { message: string }[]).map((f) => f.message).join('\n')).toContain(strays[0]);
  }, TIMEOUT);
});
