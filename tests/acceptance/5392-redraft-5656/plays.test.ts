import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, useShow, useTemp } from '../172/helpers.ts';
import { STRIP_HEIGHTS, flatPlate, heightmapPlate, readStrips, stripFailures } from '../5328/helpers.ts';
import { AC, DOCS, TIMEOUT, exportPlate, heightmapInStore, plateDoc } from '../5392/helpers.ts';
import { playedFrame, usePlayedPagesClosedAfterFile } from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const keep = usePlayedPagesClosedAfterFile();

describe('a bundle whose document has a heightmap plate plays in the web player as it draws in the app', () => {
  it(`${AC.plays} the web player draws the heightmap plate from the bundle's store: each strip's top edge stands at its heightmap height (5, 1, 7 and 3 m) within 0.4 m`, async () => {
    const evidence = temp();
    const sha = heightmapInStore(evidence);
    const out = join(temp(), 'bundle');
    exportPlate(shows(FULL), evidence, plateDoc(DOCS.heightmap, heightmapPlate(sha)), out, 'the heightmap plate exported to the web');
    const frame = await playedFrame(out, 'the heightmap plate in the web player', keep);
    expect(stripFailures(readStrips(frame, STRIP_HEIGHTS)), 'the played plate stands at the heightmap’s heights').toEqual([]);
  }, TIMEOUT);

  it(`${AC.plays} planted twin: the strip reading tells a drawn heightmap from a flat plate: a flat 3 m plate played in the web player reads 3 m on every strip and fails the heightmap’s heights on strips 0, 1 and 2`, async () => {
    const evidence = temp();
    const out = join(temp(), 'bundle');
    exportPlate(shows(FULL), evidence, plateDoc(DOCS.flat, flatPlate(3)), out, 'the flat plate exported to the web');
    const frame = await playedFrame(out, 'the flat plate in the web player', keep);
    expect(stripFailures(readStrips(frame, [3, 3, 3, 3])), 'the flat plate reads 3 m on every strip').toEqual([]);
    const failed = stripFailures(readStrips(frame, STRIP_HEIGHTS));
    expect(failed.map((f) => Number(/^strip (\d)/.exec(f)?.[1])), 'the heightmap’s heights fail on the flat plate’s strips 0, 1 and 2').toEqual([0, 1, 2]);
  }, TIMEOUT);
});
