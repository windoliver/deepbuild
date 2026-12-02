import { test } from 'node:test';
import { PROP_CELL, PROP_FROM, PROP_ID, RELOAD_STEP, ROUND_TRIP, UNLOAD_STEP, bakeCall, worldOf, writeCellDisk } from './fixtures.mjs';
import { CRITERION, PLANTED_DISCARDS_PROPS, PLANTED_KEEPS_COLLIDERS, bakeAnswer, expectNoProblems, must, propProblems, readRows, stepsFrom, unloadedCellProblems, withTemporaryFolder } from './helpers.mjs';
import { cellKey } from './rule.mjs';

const firstLine = (problems) => problems[0] ?? 'nothing';

test(`${CRITERION[4]} the planted unloader that leaves static colliders registered fails criterion 2's check while the shipped one passes it`, () => withTemporaryFolder((dir) => {
  const world = worldOf();
  const disk = writeCellDisk(dir, world);
  const unloaded = stepsFrom(UNLOAD_STEP, RELOAD_STEP);
  const shipped = readRows(bakeAnswer(bakeCall(ROUND_TRIP, world, disk, { track: [] }), 'shipped'), ROUND_TRIP, 'shipped');
  expectNoProblems(unloadedCellProblems(shipped, PROP_CELL, unloaded), `shipped: nothing of ${cellKey(PROP_CELL)} is resident while it is unloaded`);
  const tag = `--planted ${PLANTED_KEEPS_COLLIDERS}`;
  const planted = readRows(bakeAnswer(bakeCall(ROUND_TRIP, world, disk, { track: [] }), tag, [PLANTED_KEEPS_COLLIDERS]), ROUND_TRIP, tag);
  const leaks = unloadedCellProblems(planted, PROP_CELL, unloaded);
  must(leaks.length === unloaded.length && leaks.every((line) => line.includes('in colliders')) && !leaks.some((line) => line.includes('in active')), `${tag}: ${cellKey(PROP_CELL)} leaves the active set at step ${UNLOAD_STEP} but its colliders stay at every step to ${RELOAD_STEP - 1}, which criterion 2's check names; it found ${leaks.length} steps, the first: ${firstLine(leaks)}`);
}));

test(`${CRITERION[4]} the planted unloader that discards prop state fails criterion 1's check with the crate back at (10, 0, 10)`, () => withTemporaryFolder((dir) => {
  const world = worldOf();
  const disk = writeCellDisk(dir, world);
  const returned = stepsFrom(RELOAD_STEP, ROUND_TRIP.steps);
  const tag = `--planted ${PLANTED_DISCARDS_PROPS}`;
  const planted = readRows(bakeAnswer(bakeCall(ROUND_TRIP, world, disk), tag, [PLANTED_DISCARDS_PROPS]), ROUND_TRIP, tag);
  expectNoProblems(propProblems(planted, [UNLOAD_STEP - 1]), `${tag}: the crate is moved before ${cellKey(PROP_CELL)} unloads`);
  const lost = propProblems(planted, returned);
  must(lost.length === returned.length, `${tag}: after the reload the crate is never at its moved pose, which criterion 1's check names; ${lost.length} of ${returned.length} steps say so, the first: ${firstLine(lost)}`);
  const crate = planted[RELOAD_STEP].props.find((entry) => cellKey(entry.cell) === cellKey(PROP_CELL) && entry.id === PROP_ID);
  must(JSON.stringify(crate?.pos) === JSON.stringify(PROP_FROM), `${tag}: the reloaded crate is the document's, at (${PROP_FROM.join(', ')}); it is ${JSON.stringify(crate)}`);
}));
