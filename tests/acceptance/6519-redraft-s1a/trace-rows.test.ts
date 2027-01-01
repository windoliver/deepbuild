import { describe, expect, it } from 'vitest';
import {
  DASH, entryOf, inputReads, JUMP, jumpEntriesOf, MIN, namesAnEntry, orNone, playedInAReplica, shown, TAG, useBuilt,
} from './helpers.ts';

const drive = useBuilt('deep-replica', 'deep-drive');
const show = useBuilt('deep-show', 'deep-show');

describe(`${TAG} S1a: the replica's trace rows say what its actions control did`, () => {
  it(`${TAG} each press of the jump key writes one row whose entry is the one that press added to the track, and the input read of that entry answers it`, async () => {
    const { rows, track } = await playedInAReplica(drive(), ['space', 'space']);
    const jumps = rows.filter((row) => row['action'] === JUMP);
    expect(
      jumps.map((row) => (namesAnEntry(row) ? 'names its entry' : `names no entry: ${shown(row)}`)),
      `one row a press of Space, each with its entry, among ${shown(rows)}`,
    ).toEqual(['names its entry', 'names its entry']);
    expect(track, 'close answers the input track beside the trace').not.toBeNull();
    const added = jumpEntriesOf(track!.entries);
    expect(jumps.map(entryOf), `the rows' entries are the two the presses added to ${shown(track!.entries)}`).toEqual(added);
    const reads = inputReads(show(), track!, added);
    expect(
      reads.map((read) => ({ code: orNone(read['code']), entry: read['entry'] })),
      `the input read answers each row's entry: ${shown(reads)}`,
    ).toMatchObject(added.map((entry) => ({ code: 'none', entry })));
  }, 20 * MIN);

  it(`${TAG} a press of J with left Shift held, which completes the chord ShiftLeft+KeyJ, reads the chord's action and not no_action`, async () => {
    const { rows } = await playedInAReplica(drive(), ['shift-j']);
    const ofJ = rows.filter((row) => row['action'] === DASH || shown(row['why']).includes('"KeyJ"'));
    expect(
      ofJ.map((row) => ({ action: orNone(row['action']), dropped: orNone(row['dropped']), why: orNone(row['why']) })),
      `the row of the press of J among ${shown(rows)}`,
    ).toEqual([{ action: DASH, dropped: 'none', why: 'none' }]);
  }, 20 * MIN);
});
