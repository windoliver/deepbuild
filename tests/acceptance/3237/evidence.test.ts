import { beforeAll, describe, expect, it } from 'vitest';
import { keysOf, openWorld, options, passedJourney, readingOf, serverPids, shop, surface, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

describe('#3237.4102a8dc the keys run\'s video, trace and step results are evidence by hash under the journey\'s run, and a journey that failed has none', () => {
  it('#3237.4102a8dc the keys walk of the passed checkout stores its own video, trace and step results by hash, each sourced from the journey\'s run', async () => {
    const { run, options: o } = await passedJourney(world, 'checkout', []);
    const reading = await readingOf(run, o);
    for (const [what, sha] of [['video', reading.video], ['trace', reading.trace], ['step results', reading.record]] as const) {
      expect(sha, `the keys run's ${what} is stored by hash`).toMatch(/^[0-9a-f]{64}$/);
      expect(await world.evidence.verify(sha!), `the keys run's ${what} matches its hash`).toBe(true);
      expect((await world.evidence.get(sha!))?.source, `the keys run's ${what} sits under the journey's run`).toBe(run.run);
    }
    expect(reading.video, 'the keys run keeps a video of its own').not.toBe(run.video);
    expect(reading.trace, 'the keys run keeps a trace of its own').not.toBe(run.trace);
  }, 600_000);

  it('#3237.4102a8dc the checkout with no Pay button fails by pointer, reads no keys reading and starts no further shop process', async () => {
    const { runJourney } = await surface();
    const dir = shop(['no-pay']);
    const o = options(world, dir, 'checkout');
    const run = await runJourney(o);
    expect(run.outcome, 'the checkout with no Pay button fails by pointer').not.toBe('passed');
    const started = serverPids(dir).length;
    expect(started, 'the pointer run started the shop once').toBe(1);
    expect(await keysOf(run, o), 'a failed journey is not walked by keys').toBeNull();
    expect(serverPids(dir).length, 'no keys walk started the shop again').toBe(started);
  }, 600_000);
});
