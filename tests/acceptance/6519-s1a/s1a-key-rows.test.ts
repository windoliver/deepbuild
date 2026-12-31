import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TIMEOUT, chordActionFailures, entryAnswerFailures, keyRowsAfterPresses, onTheReferenceReplica, pressEntryFailures, readEntryOnTrack, replicaTrackEntries,
  useDeepDrive, useDeepShow, useScratch, type JsonObject,
} from './helpers.ts';

const drive = useDeepDrive();
const show = useDeepShow();
const scratch = useScratch();

describe('#6519 S1a: the replica\'s key rows are worked out by the actions control it runs', () => {
  it('#6519.3d5eaab2 S1a a press of the jump key writes one trace row whose entry is the {step, seq} of the entry that press added, and deep_query what: input with that entry answers it', async () => {
    onTheReferenceReplica();
    const { rows, closed } = await keyRowsAfterPresses(drive(), scratch(), ['space']);
    expect(pressEntryFailures(rows), 'the jump press writes one row naming its entry').toEqual([]);
    const entries = replicaTrackEntries(closed);
    const reply = readEntryOnTrack(show(), join(scratch(), 'evidence'), entries, rows[0]!['entry'] as JsonObject);
    expect(entryAnswerFailures(rows[0]!, reply), 'the row\'s entry is the press\'s entry on the replica\'s track').toEqual([]);
  }, TIMEOUT);

  it('#6519.3d5eaab2 S1a a press of a key that completes a two-key chord reads the chord\'s action, not no_action', async () => {
    onTheReferenceReplica();
    const { rows } = await keyRowsAfterPresses(drive(), scratch(), ['shift-j']);
    expect(chordActionFailures(rows), 'the press completing Shift and J reads dash').toEqual([]);
  }, TIMEOUT);
});
