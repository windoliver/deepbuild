import { test } from 'node:test';
import { ROUND_TRIP, LAST_STEP, MOVE_BEFORE_STEP, PROP_CELL, RELOAD_STEP, UNLOAD_STEP, activeSetsByRule, bakeCall, worldOf, writeCellDisk } from './fixtures.mjs';
import { CRITERION, bakeAnswer, expectNoProblems, must, propProblems, readRows, rowProblems, stepsFrom, withTemporaryFolder } from './helpers.mjs';
import { cellKey, unloadAndReload } from './rule.mjs';

const MOVE_SETTLED = MOVE_BEFORE_STEP + 10;
const checkedSteps = [...stepsFrom(0, MOVE_BEFORE_STEP - 10), ...stepsFrom(MOVE_SETTLED, LAST_STEP + 1)];

test(`${CRITERION[1]} a crate moved to (14, 0, 12) in cell [0, 0] is back at (14, 0, 12) with the expected full-state hash when the walker returns 600 steps after [0, 0] unloads`, () => withTemporaryFolder((dir) => {
  const world = worldOf();
  const sets = activeSetsByRule(ROUND_TRIP, world);
  const { unload, reload } = unloadAndReload(sets, PROP_CELL);
  must(unload === UNLOAD_STEP && reload === RELOAD_STEP && reload - unload === 600, `the fixture's walk unloads ${cellKey(PROP_CELL)} at step ${UNLOAD_STEP} and reloads it 600 steps later; the rule gives ${unload} and ${reload}`);
  const tag = 'the round trip';
  const rows = readRows(bakeAnswer(bakeCall(ROUND_TRIP, world, writeCellDisk(dir, world)), tag), ROUND_TRIP, tag);
  expectNoProblems(propProblems(rows, [UNLOAD_STEP - 1, ...stepsFrom(RELOAD_STEP, LAST_STEP + 1)]), `${tag}: the crate keeps its moved pose before ${cellKey(PROP_CELL)} unloads and from its reload on`);
  expectNoProblems(rowProblems(rows, sets, world, checkedSteps, (step) => step >= MOVE_SETTLED), `${tag}: each step's resident row and full-state hash equal those its resident cells' documents and the crate's moved pose give`);
}));
