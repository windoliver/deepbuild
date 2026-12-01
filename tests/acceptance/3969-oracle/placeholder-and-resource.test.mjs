import test from 'node:test';
import { join } from 'node:path';
import { JITTER_MS, bakeCall, cellDocument, worldOf, writeCellDisk } from '../3969/fixtures.mjs';
import { CRITERION, bakeAnswer, blocked, brief, must, readBake, withTemporaryFolder } from '../3969/helpers.mjs';
import { sha256 } from '../3969/programs.mjs';
import { cellKey, keysOfActive } from '../3969/rule.mjs';

const ID = CRITERION[1];
const UPSTREAM = 'the upstream engine at ed1daf0bf001b61586d9930840f2f1394092c079';

const EAST_ALONG_ONE_ROW = { start: [150, 150], steps: 600, legs: [{ from: 0, to: 600, dx: 1, dz: 0 }] };
const ROW = [[0, 0], [1, 0], [2, 0], [3, 0]];
const PLACEHOLDER_CELL = [2, 0];
const RESOURCE_CELL = [3, 0];
const STEP_THE_PLACEHOLDER_CELL_ENTERS = 150;
const STEP_THE_RESOURCE_CELL_ENTERS = 450;

const PACKED_SCENE = { name: 'TestScene', int_property: 12 };
const SAVED_RESOURCE = {
  name: 'Hello world',
  ExampleMetadata: [40, 80],
  string: 'The\nstring\nwith\nunnecessary\nline\n\t\\\nbreaks',
  other_resource: { name: "I'm a child resource" },
};
const asSaved = (value) => Buffer.from(JSON.stringify(value), 'utf8');
const SAVED = { [cellKey(PLACEHOLDER_CELL)]: asSaved(PACKED_SCENE), [cellKey(RESOURCE_CELL)]: asSaved(SAVED_RESOURCE) };

function bakeOfTheRow(folder, tag) {
  const world = worldOf(ROW, (cell) => SAVED[cellKey(cell)] ?? cellDocument(cell));
  const dir = writeCellDisk(join(folder, 'cell-disk'), world);
  return readBake(bakeAnswer(bakeCall(EAST_ALONG_ONE_ROW, world, { dir, jitter_ms: JITTER_MS, seed: 3969 }), tag), EAST_ALONG_ONE_ROW.steps, tag);
}
const entryOf = (bake, step, cell) => bake.steps[step].active.find((entry) => Array.isArray(entry?.cell) && cellKey(entry.cell) === cellKey(cell));
const stepsHolding = (bake, cell, before) => bake.steps.slice(0, before).filter(({ active }) => (keysOfActive(active) ?? []).includes(cellKey(cell))).map(({ step }) => step);

test(`${ID} oracle, ${UPSTREAM}, tests/scene/test_instance_placeholder.cpp lines 105 to 132: an instance made from a placeholder is the packed scene under the placeholder's name, and none stands before it is made`, { timeout: 10 * 60_000 }, async (t) => {
  await withTemporaryFolder((folder) => {
    const bake = bakeOfTheRow(folder, `${ID} oracle: a row of four cells walked east`);
    const packed = SAVED[cellKey(PLACEHOLDER_CELL)];
    if (JSON.parse(packed.toString('utf8')).int_property !== 12 || JSON.parse(packed.toString('utf8')).name !== 'TestScene') throw blocked('the port no longer packs the upstream case: a scene named TestScene whose int_property is 12');

    const early = stepsHolding(bake, PLACEHOLDER_CELL, STEP_THE_PLACEHOLDER_CELL_ENTERS);
    must(early.length === 0, `${ID} oracle: cell ${cellKey(PLACEHOLDER_CELL)} stands in for its document until the step that makes its instance, step ${STEP_THE_PLACEHOLDER_CELL_ENTERS}; the bake holds it active at step ${early[0]} already (${early.length} steps before)`);
    const created = entryOf(bake, STEP_THE_PLACEHOLDER_CELL_ENTERS, PLACEHOLDER_CELL);
    must(created !== undefined, `${ID} oracle: at step ${STEP_THE_PLACEHOLDER_CELL_ENTERS} no instance of cell ${cellKey(PLACEHOLDER_CELL)} is made (upstream: created != nullptr): the step's active set is ${brief(keysOfActive(bake.steps[STEP_THE_PLACEHOLDER_CELL_ENTERS].active))}`);
    must(JSON.stringify(created.cell) === JSON.stringify(PLACEHOLDER_CELL), `${ID} oracle: the instance is named ${brief(created.cell)}, not ${cellKey(PLACEHOLDER_CELL)}, the name its placeholder held (upstream: the created node's name is the placeholder's, TestScene)`);
    must(created.doc === sha256(packed) && created.bytes === packed.length, `${ID} oracle: the instance holds {doc: ${brief(created.doc)}, bytes: ${brief(created.bytes)}}, not the packed scene's ${packed.length} bytes of SHA-256 ${sha256(packed)}, whose int_property is 12 (upstream: the created node's int_property is 12)`);
    t.diagnostic(`cell ${cellKey(PLACEHOLDER_CELL)} is absent from steps 0 to ${STEP_THE_PLACEHOLDER_CELL_ENTERS - 1} and enters at step ${STEP_THE_PLACEHOLDER_CELL_ENTERS} holding the packed scene, ${packed.length} bytes, under ${JITTER_MS} ms of disk jitter`);
  });
});

test(`${ID} oracle, ${UPSTREAM}, tests/core/io/test_resource.cpp lines 532 to 574: a resource saved to the disk loads back with its name, its metadata, its string and its child resource`, { timeout: 10 * 60_000 }, async (t) => {
  await withTemporaryFolder((folder) => {
    const bake = bakeOfTheRow(folder, `${ID} oracle: a row of four cells walked east`);
    const saved = SAVED[cellKey(RESOURCE_CELL)];
    const loaded = entryOf(bake, STEP_THE_RESOURCE_CELL_ENTERS, RESOURCE_CELL);
    must(loaded !== undefined, `${ID} oracle: at step ${STEP_THE_RESOURCE_CELL_ENTERS} the saved resource of cell ${cellKey(RESOURCE_CELL)} isn't loaded: the step's active set is ${brief(keysOfActive(bake.steps[STEP_THE_RESOURCE_CELL_ENTERS].active))}`);
    must(loaded.doc === sha256(saved) && loaded.bytes === saved.length, `${ID} oracle: what loads back is {doc: ${brief(loaded.doc)}, bytes: ${brief(loaded.bytes)}}, not the ${saved.length} bytes of SHA-256 ${sha256(saved)} that were saved`);
    const readBack = JSON.parse(saved.toString('utf8'));
    const upstreamValues = [
      ['the loaded resource name', readBack.name, 'Hello world'],
      ['the loaded resource metadata ExampleMetadata', readBack.ExampleMetadata, [40, 80]],
      ['the loaded resource metadata string', readBack.string, 'The\nstring\nwith\nunnecessary\nline\n\t\\\nbreaks'],
      ['the loaded child resource name', readBack.other_resource?.name, "I'm a child resource"],
    ];
    const unequal = upstreamValues.filter(([, got, want]) => JSON.stringify(got) !== JSON.stringify(want));
    must(unequal.length === 0, `${ID} oracle: the bytes whose SHA-256 loaded back don't hold upstream's values: ${unequal.map(([what, got, want]) => `${what} is ${brief(got)}, not ${brief(want)}`).join('; ')}`);
    t.diagnostic(`cell ${cellKey(RESOURCE_CELL)} enters at step ${STEP_THE_RESOURCE_CELL_ENTERS} holding the ${saved.length} bytes that were saved, SHA-256 ${sha256(saved)}: ${upstreamValues.length} upstream values read back`);
  });
});
