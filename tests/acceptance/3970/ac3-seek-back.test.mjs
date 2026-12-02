import { test } from 'node:test';
import { LAST_STEP, ROUND_TRIP, SEEK_TO, activeSetsByRule, bakeCall, worldOf, writeCellDisk } from './fixtures.mjs';
import { CRITERION, bakeAnswer, brief, expectNoProblems, must, readRows, rowProblems, withTemporaryFolder } from './helpers.mjs';
import { cellKey } from './rule.mjs';

test(`${CRITERION[3]} a seek from step 1,200 back to step 400 gives step 400's resident colliders and probes byte-for-byte`, () => withTemporaryFolder((dir) => {
  const world = worldOf();
  const sets = activeSetsByRule(ROUND_TRIP, world);
  must(cellKey(sets[SEEK_TO][0]) !== cellKey(sets[LAST_STEP][0]), `the walk's resident cells at steps ${SEEK_TO} and ${LAST_STEP} differ, so a seek that keeps step ${LAST_STEP}'s set is seen`);
  const tag = 'the round trip with a seek';
  const reply = bakeAnswer(bakeCall(ROUND_TRIP, world, writeCellDisk(dir, world), { track: [], seeks: [{ to: SEEK_TO }] }), tag);
  const rows = readRows(reply, ROUND_TRIP, tag);
  expectNoProblems(rowProblems(rows, sets, world, [SEEK_TO, LAST_STEP], () => false), `${tag}: the played rows at steps ${SEEK_TO} and ${LAST_STEP} are their resident cells'`);
  const seek = Array.isArray(reply.seeks) ? reply.seeks[0] : undefined;
  const resident = seek?.resident?.cells;
  must(seek?.to === SEEK_TO && resident !== undefined, `${tag}: seeks[0] is {to: ${SEEK_TO}, resident: {cells: <the cells item's row at step ${SEEK_TO}>}}; it is ${brief(seek)}`);
  for (const list of ['colliders', 'probes']) {
    const [seen, played] = [JSON.stringify(resident[list]), JSON.stringify(rows[SEEK_TO][list])];
    must(seen === played, `${tag}: after the seek, ${list} are step ${SEEK_TO}'s byte-for-byte; the seek gives ${seen.slice(0, 400)} where play gave ${played.slice(0, 400)}`);
  }
  must(resident.deep_hash === rows[SEEK_TO].deep_hash, `${tag}: the seek's full-state hash of the cells item at step ${SEEK_TO} is play's, ${rows[SEEK_TO].deep_hash}; it is ${brief(resident.deep_hash)}`);
}));
