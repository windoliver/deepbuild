import { describe, expect, it } from 'vitest';
import { SeriesStore } from '../../../packages/extension-host/src/series.ts';
import type { Connection } from '../../../packages/record/src/index.ts';
import { AC, clock, openWorld, timeOfDay } from './world.ts';

const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const SOURCE = { name: 'ext.shop.metrics', timeout: 5_000 };
const SERIES = 'checkout';
const TEN = timeOfDay('10:00:00');

describe(`${AC[1]} A series window reopened after a restart closes at its end plus its source's timeout`, () => {
  it(`${AC[1]} two values landed in 10:00 before a restart and one with as_of 10:00:59 landed after a tick at 10:01:01 make one 10:00 rollup with count 3`, async () => {
    const c = clock(timeOfDay('10:00:10'));
    const w = await openWorld(c);
    const beforeRestart = new SeriesStore({ record: w.record, evidence: w.evidence, now: c.now, connection: CORE, timeoutOf: () => undefined });
    await beforeRestart.land(SOURCE, timeOfDay('10:00:10'), new Map([[SERIES, 1]]));
    c.set(timeOfDay('10:00:20'));
    await beforeRestart.land(SOURCE, timeOfDay('10:00:20'), new Map([[SERIES, 2]]));

    let sourceIsLive = false;
    const afterRestart = new SeriesStore({
      record: w.record, evidence: w.evidence, now: c.now, connection: CORE,
      timeoutOf: (name) => (sourceIsLive && name === SOURCE.name ? SOURCE.timeout : undefined),
    });
    c.set(timeOfDay('10:00:30'));
    await afterRestart.tick();
    sourceIsLive = true;
    c.set(timeOfDay('10:01:01'));
    await afterRestart.tick();
    await afterRestart.land(SOURCE, timeOfDay('10:00:59'), new Map([[SERIES, 6]]));
    c.set(timeOfDay('10:01:06'));
    await afterRestart.tick();

    const kept = await afterRestart.rollup(SOURCE.name, 'minute', TEN);
    expect(typeof kept === 'object' && kept !== null ? kept[SERIES] : kept, 'the 10:00 minute\'s rollup as the record holds it').toEqual({ min: 1, max: 6, mean: 3, last: 6, count: 3 });
    const closes = (await w.events('reading.rollup')).map((e) => e.data as { source: string; span: string; start: number })
      .filter((d) => d.source === SOURCE.name && d.span === 'minute' && d.start === TEN);
    expect(closes.length, 'the 10:00 minute closed once').toBe(1);
  });
});
