import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLEAN, CRITERIA, EMPTY_AS_MISSING, EMPTY_FRAME, FRAMES, MISSING_AS_EMPTY, SEED, SEEK_ORDERS, TIMEOUT, cleanRemovalFailures, emptyTableFailures,
  geometryFailures, missingTableFailures, restart, seekFailures, seekOrders, seekRead, straightRead, twinRemovalFailures, useEvidence, useShows,
  writeSimulated,
} from './helpers.ts';

const ID = CRITERIA.emptyCell;
const shows = useShows([CLEAN, MISSING_AS_EMPTY, EMPTY_AS_MISSING]);
const evidence = useEvidence();

function cleanSequenceFailures(bin: string): string[] {
  const ev = evidence();
  const store = join(ev, 'store');
  const table = writeSimulated(bin, ev, store);
  const orders = seekOrders(SEEK_ORDERS, FRAMES, SEED);
  const replies = restart(bin, ev, [straightRead(store, table.key), ...orders.map((o) => seekRead(store, table.key, o))]);
  const straight = replies[0]!.frames;
  return [
    ...emptyTableFailures(table),
    ...cleanRemovalFailures(replies),
    ...geometryFailures('played straight', straight, table),
    ...orders.flatMap((o, n) => seekFailures(n, o, replies[n + 1]!.frames, straight)),
  ];
}

function missingTwinFailures(bin: string): string[] {
  const ev = evidence();
  const cleanStore = join(ev, 'clean');
  const clean = writeSimulated(shows.bin(CLEAN), ev, cleanStore);
  const store = join(ev, 'twin');
  const twin = writeSimulated(bin, ev, store, [EMPTY_FRAME]);
  const replies = restart(bin, ev, [straightRead(store, twin.key)]);
  return [
    ...missingTableFailures(twin),
    ...twinRemovalFailures(replies, twin.entry),
    ...(replies[0]!.verdict === 'PASS' ? [] : [`the read of the twin after its rebuild reads ${replies[0]!.verdict}, not PASS`]),
    ...geometryFailures('the read of the twin after its rebuild', replies[0]!.frames, clean),
  ];
}

describe(`${ID} a 60-frame sequence whose frame 20 is empty reads no geometry there, and its twin with frame 20's cell missing is removed and rebuilt`, () => {
  it(`${ID} the clean sequence reads no geometry at frame 20 and its own at frames 19 and 21, the same in 100 seeded seek orders as played straight`, () => {
    expect(cleanSequenceFailures(shows.bin(CLEAN))).toEqual([]);
  }, TIMEOUT);

  it(`${ID} the twin with frame 20's cell missing is removed and rebuilt, naming frame 20`, () => {
    expect(missingTwinFailures(shows.bin(CLEAN))).toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted reader that takes a missing cell for empty plays the twin and fails, naming frame 20`, () => {
    const failures = missingTwinFailures(shows.bin(MISSING_AS_EMPTY));
    expect(failures.some((f) => f.includes(`not removed naming frame ${EMPTY_FRAME}`)), `a failure naming frame ${EMPTY_FRAME}; the failures are ${JSON.stringify(failures).slice(0, 3000)}`).toBe(true);
  }, TIMEOUT);

  it(`${ID} a planted reader that takes empty for missing removes the clean sequence and fails, naming frame 20`, () => {
    const failures = cleanSequenceFailures(shows.bin(EMPTY_AS_MISSING));
    expect(failures.some((f) => f.includes('removed the clean sequence') && f.endsWith(`at frame ${EMPTY_FRAME}`)), `a failure naming frame ${EMPTY_FRAME}; the failures are ${JSON.stringify(failures).slice(0, 3000)}`).toBe(true);
  }, TIMEOUT);
});
