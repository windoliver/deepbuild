import { test } from 'node:test';
import { MOVE_ENTRY, PROP_CELL, PROP_FROM, PROP_ID, PROP_TO, RELOAD_STEP, ROUND_TRIP, UNLOAD_STEP, activeSetsByRule, bakeCall, cellContents, expectedRow, worldOf, writeCellDisk } from '../3970/fixtures.mjs';
import { CRITERION, bakeAnswer, brief, expectNoProblems, must, readRows, stepsFrom, unloadedCellProblems, withTemporaryFolder } from '../3970/helpers.mjs';
import { sha256 } from '../3970/programs.mjs';
import { cellKey } from '../3970/rule.mjs';

const ID = CRITERION[1];
const UPSTREAM = 'godot at ed1daf0bf001b61586d9930840f2f1394092c079, tests/scene/test_instance_placeholder.cpp';
const PACKED_SCENE = { id: 'TestScene', pos: [5, 0, 5], int_property: 12 };

function worldWithThePackedScene() {
  const world = worldOf();
  const key = cellKey(PROP_CELL);
  const authored = cellContents(PROP_CELL);
  const contents = { ...authored, props: [...authored.props, PACKED_SCENE] };
  const bytes = Buffer.from(JSON.stringify(contents), 'utf8');
  const doc = sha256(bytes);
  world.documents.set(key, { cell: PROP_CELL, contents, bytes, doc });
  world.cells[key] = { ...world.cells[key], doc };
  return world;
}

const propAt = (rows, step, id) => (rows[step]?.props ?? []).find((entry) => Array.isArray(entry?.cell) && cellKey(entry.cell) === cellKey(PROP_CELL) && entry.id === id);
const activeEntryAt = (rows, step) => (rows[step]?.active ?? []).find((entry) => Array.isArray(entry?.cell) && cellKey(entry.cell) === cellKey(PROP_CELL));

function bakeOfTheRoundTrip(folder, track, tag) {
  const world = worldWithThePackedScene();
  const rows = readRows(bakeAnswer(bakeCall(ROUND_TRIP, world, writeCellDisk(folder, world), { track }), tag), ROUND_TRIP, tag);
  expectNoProblems(unloadedCellProblems(rows, PROP_CELL, stepsFrom(UNLOAD_STEP, RELOAD_STEP)), `${tag}: from step ${UNLOAD_STEP} to ${RELOAD_STEP - 1} only the placeholder of ${cellKey(PROP_CELL)} stands: nothing of it is resident`);
  return { world, rows };
}

test(`${ID} oracle, ${UPSTREAM} lines 105 to 132: a prop reloaded with no override is the packed one, under its own name, with int_property 12`, () => withTemporaryFolder((folder) => {
  const tag = `${ID} oracle: the round trip with no override`;
  const { world, rows } = bakeOfTheRoundTrip(folder, [], tag);
  const created = propAt(rows, RELOAD_STEP, PACKED_SCENE.id);
  must(created !== undefined, `${tag}: at step ${RELOAD_STEP}, when ${cellKey(PROP_CELL)} reloads, a prop named ${PACKED_SCENE.id} is resident (upstream: created != nullptr); the props are ${brief(rows[RELOAD_STEP]?.props)}`);
  const want = { cell: PROP_CELL, ...PACKED_SCENE };
  must(JSON.stringify(created) === JSON.stringify(want), `${tag}: the reloaded prop is ${JSON.stringify(created)}, not the packed ${JSON.stringify(want)} (upstream: the name is TestScene and int_property is 12)`);
  const row = expectedRow(activeSetsByRule(ROUND_TRIP, world)[RELOAD_STEP], world, false);
  must(rows[RELOAD_STEP].deep_hash === row.deep_hash, `${tag}: the full-state hash at step ${RELOAD_STEP} is the packed documents' ${row.deep_hash}; it is ${brief(rows[RELOAD_STEP].deep_hash)}`);
}));

test(`${ID} oracle, ${UPSTREAM} lines 213 to 238: a prop's override wins over its packed value on reload, as 45 wins over 12, and the packed document is unchanged`, () => withTemporaryFolder((folder) => {
  const tag = `${ID} oracle: the round trip with the crate's override`;
  const { world, rows } = bakeOfTheRoundTrip(folder, [MOVE_ENTRY], tag);
  const created = propAt(rows, RELOAD_STEP, PROP_ID);
  must(JSON.stringify(created?.pos) === JSON.stringify(PROP_TO), `${tag}: at step ${RELOAD_STEP} the reloaded ${PROP_ID} is at the override (${PROP_TO.join(', ')}), not the packed (${PROP_FROM.join(', ')}) (upstream: int_property is 45, not 12); it is ${JSON.stringify(created)}`);
  const packed = world.documents.get(cellKey(PROP_CELL)).contents.props.find((entry) => entry.id === PROP_ID);
  const overridden = { cell: PROP_CELL, ...packed, pos: PROP_TO };
  must(JSON.stringify(created) === JSON.stringify(overridden), `${tag}: only the overridden field differs from the packed prop: the reloaded one is ${JSON.stringify(created)}, not ${JSON.stringify(overridden)}`);
  const untouched = propAt(rows, RELOAD_STEP, PACKED_SCENE.id);
  must(JSON.stringify(untouched) === JSON.stringify({ cell: PROP_CELL, ...PACKED_SCENE }), `${tag}: the prop with no override in the same cell reloads as packed, int_property 12; it is ${JSON.stringify(untouched)}`);
  const { doc, bytes } = world.documents.get(cellKey(PROP_CELL));
  const entry = activeEntryAt(rows, RELOAD_STEP);
  must(entry?.doc === doc && entry?.bytes === bytes.length, `${tag}: the override lives outside the packed document: at step ${RELOAD_STEP} ${cellKey(PROP_CELL)} still names its ${bytes.length} bytes of SHA-256 ${doc}; its entry is ${brief(entry)}`);
}));
