import { afterAll, describe, expect, it } from 'vitest';
import { AC, copyOf, eventIds, firstDiffering, FOLD_EVENTS, foldFixture, openAndClose, projectionsOf, rebuildReadings, removeTemps, requireRecordBuilt } from './fixtures.ts';

afterAll(() => removeTemps());

describe('a fixture record whose projections an older fold wrote, with the same columns', () => {
  // deadline: two opens and one replay of 1,000 events, bounded so a hang fails
  it(`${AC.fold} is opened by this build, which rebuilds it once, and every projection equals a fresh replay's, row for row`, async () => {
    requireRecordBuilt();
    const fixture = foldFixture();
    const path = copyOf(fixture.record);
    expect(eventIds(path).size, 'the fixture record holds 1,000 events').toBe(FOLD_EVENTS);
    const before = rebuildReadings(path);
    const opened = await projectionsOf(path, false);
    const after = rebuildReadings(path);
    const replayed = await projectionsOf(copyOf(fixture.record), true);
    const differs = firstDiffering(opened.tables, replayed.tables);
    expect(differs, `the record this build opened serves the rows of a fresh replay; the first table that differs is ${differs}`).toBeUndefined();
    expect({ rebuilds: after - before, replays: opened.replayed }, 'the open rebuilds the record once: one rebuild reading kept with the record and one replay told').toEqual({ rebuilds: 1, replays: 1 });
  }, 300_000);

  // deadline: two opens of 1,000 events, bounded so a hang fails
  it(`${AC.once} opened a second time by the same build, rebuilds 0 projections`, async () => {
    requireRecordBuilt();
    const path = copyOf(foldFixture().record);
    await openAndClose(path);
    const before = rebuildReadings(path);
    const second = await openAndClose(path);
    const after = rebuildReadings(path);
    expect({ rebuilds: after - before, replays: second.replayed }, 'the second open of the same record by the same build replays nothing and adds no rebuild reading').toEqual({ rebuilds: 0, replays: 0 });
  }, 300_000);
});
