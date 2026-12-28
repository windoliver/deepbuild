import { describe, expect, it, vi } from 'vitest';
import type { RecordStore } from '../../../packages/record/src/index.ts';
import { LATE, late } from './packages.ts';
import { AC, clock, closeHost, loadedIds, openHost, openWorld, settled, timeOfDay, untilTrue } from './world.ts';

const READS: ReadonlySet<string | symbol> = new Set(['raw', 'read']);
const ENV_LOCAL = (version: string): { id: string; version: string; provides: string[] }[] => [{ id: 'env-local', version, provides: ['environment@1'] }];

function recordHoldingItsNextRead(record: RecordStore): { record: RecordStore; hold(): void; letGo(): void; held: string[] } {
  let armed = false;
  let letGo!: () => void;
  const gate = new Promise<void>((resolve) => { letGo = resolve; });
  const held: string[] = [];
  const fixture = new Proxy(record, {
    get: (target, key) => {
      const value: unknown = Reflect.get(target, key, target);
      const call = typeof value === 'function' ? value.bind(target) as (...args: unknown[]) => unknown : value;
      if (!armed || !READS.has(key)) return call;
      return (...args: unknown[]) => {
        armed = false;
        held.push(`record.${String(key)}(${JSON.stringify(args[0])})`);
        return gate.then(() => (call as (...a: unknown[]) => unknown)(...args));
      };
    },
  });
  return { record: fixture, hold: () => { armed = true; }, letGo, held };
}

describe(`${AC[8]} ready() starts only a package nothing else is starting and that is still the one loaded`, () => {
  it(`${AC[8]} load(p) resumes after ready() set the host ready and before ready's loop reads the loaded packages: p was started once and is loaded`, async () => {
    const c = clock(timeOfDay('10:00:00'));
    const first = await openWorld(c);
    const before = await openHost(first, { firstParty: ENV_LOCAL('1.0.0') });
    const starts = async (): Promise<number> => (await first.events('process.starting')).length;
    const installed = await before.install({ from: late(), builtBy: null });
    if (!(await before.check(installed)).passed) throw Error('set-up: the package passes its check');
    const startsBeforeALoad = await starts();
    if ((await before.load(installed)).status !== 'loaded') throw Error('set-up: the package loads on its own');
    const startsOfOneLoad = (await starts()) - startsBeforeALoad;
    if (startsOfOneLoad !== 1) throw Error(`set-up: one load of the package starts one process: ${startsOfOneLoad}`);
    await closeHost(before);
    await first.close();

    const w = await openWorld(c, first.dir);
    const gated = recordHoldingItsNextRead(w.record);
    const h = await openHost(w, { record: gated.record, firstParty: ENV_LOCAL('1.1.0'), ready: 'left to the test' });
    const p = (await h.installed()).find((x) => x.id === LATE);
    if (!p || !h.checked(p)) throw Error('set-up: the package is installed and checked before the restart');
    const startsBefore = (await w.events('process.starting')).length;

    gated.hold();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const loading = h.load(p);
    const readying = settled(h.ready());
    vi.useRealTimers();
    await untilTrue(async () => (await loadedIds(h)).includes(LATE));
    if (gated.held.length !== 1) throw Error(`set-up: ready() waits on its first record read while the load adds the package: ${JSON.stringify(gated.held)}`);
    gated.letGo();
    const [ready, load] = await Promise.all([readying, loading]);

    expect(ready, 'ready()').toBe('resolved');
    expect(load.status === 'loaded' ? 'loaded' : `refused: ${load.reason}`, 'load(p)').toBe('loaded');
    expect(await loadedIds(h), 'the packages loaded once both finished').toEqual([LATE]);
    const started = (await w.events('process.starting')).length - startsBefore;
    expect(started, 'processes started for p').toBe(startsOfOneLoad);
  }, 240_000);
});
