import { test } from 'node:test';
import { ROUND_TRIP, PROP_CELL, RELOAD_STEP, UNLOAD_STEP, activeSetsByRule, bakeCall, worldOf, writeCellDisk } from './fixtures.mjs';
import { CRITERION, bakeAnswer, expectNoProblems, must, readRows, stepsFrom, unloadedCellProblems, withTemporaryFolder } from './helpers.mjs';
import { cellKey, stepsHolding } from './rule.mjs';

test(`${CRITERION[2]} while cell [0, 0] is unloaded no collider, item or local probe of it is resident and the meters count only the resident cells`, () => withTemporaryFolder((dir) => {
  const world = worldOf();
  const sets = activeSetsByRule(ROUND_TRIP, world);
  const unloaded = stepsFrom(UNLOAD_STEP, RELOAD_STEP);
  must(unloaded.every((step) => !stepsHolding(sets, PROP_CELL)[step]), `the rule keeps ${cellKey(PROP_CELL)} out of the active set from step ${UNLOAD_STEP} to ${RELOAD_STEP - 1}`);
  const tag = 'the round trip';
  const reply = bakeAnswer(bakeCall(ROUND_TRIP, world, writeCellDisk(dir, world), { track: [] }), tag);
  const rows = readRows(reply, ROUND_TRIP, tag);
  must(rows[UNLOAD_STEP - 1].colliders.some((c) => JSON.stringify(c.cell) === JSON.stringify(PROP_CELL)), `${tag}: ${cellKey(PROP_CELL)}'s colliders are resident at step ${UNLOAD_STEP - 1}, before it unloads: ${JSON.stringify(rows[UNLOAD_STEP - 1].colliders).slice(0, 300)}`);
  expectNoProblems(unloadedCellProblems(rows, PROP_CELL, unloaded), `${tag}: from step ${UNLOAD_STEP} to ${RELOAD_STEP - 1} the active world holds nothing of ${cellKey(PROP_CELL)}`);
  const meters = reply.meters?.cells ?? {};
  const last = rows[ROUND_TRIP.steps - 1];
  const want = { 'cells.resident': last.active.length, 'cells.colliders_resident': last.colliders.length, 'cells.probes_resident': last.probes.length };
  const got = Object.fromEntries(Object.keys(want).map((name) => [name, meters[name]]));
  must(JSON.stringify(got) === JSON.stringify(want), `${tag}: meters.cells reads the last step's resident cells, colliders and probes, ${JSON.stringify(want)}; it reads ${JSON.stringify(got)}`);
}));
