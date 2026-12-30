import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLEAN, CRITERIA, KILL_POINTS, LISTS_FILES, PARTS_WRITTEN, TIMEOUT, afterKillFailures, cleanRebuild, filesIn, killWriterAt, readCall,
  restart, useEvidence, useShows, type KillPoint,
} from './helpers.ts';

const ID = CRITERIA.killPoints;
const shows = useShows([CLEAN, LISTS_FILES]);
const evidence = useEvidence();

async function killAtEachPoint(bin: string): Promise<Record<KillPoint, string[]>> {
  const ev = evidence();
  const clean = cleanRebuild(shows.bin(CLEAN), ev);
  const out = {} as Record<KillPoint, string[]>;
  for (const point of KILL_POINTS) {
    const store = join(ev, point);
    const written = await killWriterAt(bin, ev, store, point);
    const failures = written === PARTS_WRITTEN[point] ? [] : [`the writer paused at ${point} with ${written} parts written, not ${PARTS_WRITTEN[point]}`];
    if (PARTS_WRITTEN[point] > 0 && filesIn(store) === 0) failures.push(`the writer killed at ${point} left no file in its store`);
    const [read] = restart(bin, ev, [readCall(store, clean.committed.key, 'off')]);
    out[point] = [...failures, ...afterKillFailures(point, read!, clean.committed.key, clean.frames)];
  }
  return out;
}

describe(`${ID} a sequence's writer killed at any of six points leaves a whole entry or none`, () => {
  it(`${ID} after each of six kills and a restart a reader finds no entry under the job's key for the first five and the whole entry after the commit`, async () => {
    expect(await killAtEachPoint(shows.bin(CLEAN))).toEqual(Object.fromEntries(KILL_POINTS.map((p) => [p, []])));
  }, TIMEOUT);

  it(`${ID} a planted reader that lists files plays part of the sequence after the second to fifth kills and fails, naming the first frame it read`, async () => {
    const failures = await killAtEachPoint(shows.bin(LISTS_FILES));
    for (const point of KILL_POINTS.slice(1, 5)) {
      expect(failures[point].some((f) => f.includes(`after the kill ${point}`) && /the first frame it read \d+/.test(f)), `a failure after the kill ${point} naming the first frame read; the failures are ${JSON.stringify(failures[point]).slice(0, 2000)}`).toBe(true);
    }
  }, TIMEOUT);
});
