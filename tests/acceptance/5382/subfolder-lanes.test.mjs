import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CHECKOUT, FIXTURE, OWN, affected, blocksOf, importingTestFile, laneJson, listBlocks, scene } from '../3419/helpers.mjs';

const LANED = `tests/acceptance/${OWN}/jobs/`;
const BESIDE = `tests/acceptance/${OWN}/checks/`;
const SUITE_125 = ['jobs', 'checks', 'probe'].map((name) => `tests/acceptance/125/${name}/`);

function checkoutBox() {
  const env = { ...process.env };
  for (const name of ['NODE_TEST_CONTEXT', 'DEEP_THROTTLE', 'DEEP_THROTTLE_TABLE', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_CONFIG_PARAMETERS']) delete env[name];
  return { cwd: CHECKOUT, env };
}

const blockNamedBy = (lane, name) => ((lane.timed ?? []).includes(name) ? 'timed' : (lane.slow ?? []).includes(name) ? 'slow' : 'alone');

test('#5382.7b2d0e80 a lane file in a subfolder of a suite runs that subfolder\'s files alone, its timed file in the timed block and its slow file in the slow block, and leaves a sibling subfolder with no lane file in the parallel block', (t) => {
  const box = scene(t, { commits: [{ files: {
    [`${LANED}fixture.mjs`]: FIXTURE, [`${LANED}plain.test.mjs`]: importingTestFile(), [`${LANED}budgets.test.mjs`]: importingTestFile(), [`${LANED}build.test.mjs`]: importingTestFile(),
    [`${LANED}lane.json`]: laneJson({ timed: ['budgets.test.mjs'], slow: ['build.test.mjs'] }),
    [`${BESIDE}fixture.mjs`]: FIXTURE, [`${BESIDE}plain.test.mjs`]: importingTestFile(),
  } }] });

  const listed = affected(box, ['--list', `${LANED}fixture.mjs`, `${BESIDE}fixture.mjs`]);
  assert.equal(listed.status, 0, `affected.mjs --list did not run\n${listed.all}`);
  const blocks = listBlocks(listed.stdout);
  assert.deepEqual(blocksOf(blocks, `${LANED}plain.test.mjs`), ['alone node'], `affected.mjs --list does not run ${LANED}plain.test.mjs, beside ${LANED}lane.json, in the alone block, and only there\n${listed.all}`);
  assert.deepEqual(blocksOf(blocks, `${LANED}budgets.test.mjs`), ['timed node'], `affected.mjs --list does not list ${LANED}budgets.test.mjs, which ${LANED}lane.json names timed, in the timed block, and only there\n${listed.all}`);
  assert.deepEqual(blocksOf(blocks, `${LANED}build.test.mjs`), ['slow node'], `affected.mjs --list does not list ${LANED}build.test.mjs, which ${LANED}lane.json names slow, in the slow block, and only there\n${listed.all}`);
  assert.deepEqual(blocksOf(blocks, `${BESIDE}plain.test.mjs`), ['parallel node'], `affected.mjs --list does not leave ${BESIDE}plain.test.mjs, in a sibling subfolder with no lane file, in the parallel block, and only there\n${listed.all}`);
});

test('#5382.7b2d0e80 #125\'s jobs/, checks/ and probe/ lane files take effect: affected.mjs --list puts each file their timed and slow lists name in that block and every other file of the three folders in the alone block', () => {
  const wanted = {};
  for (const folder of SUITE_125) {
    const lane = JSON.parse(readFileSync(join(CHECKOUT, folder, 'lane.json'), 'utf8'));
    for (const name of readdirSync(join(CHECKOUT, folder)).filter((name) => /\.test\.(?:ts|mjs|js)$/.test(name))) wanted[`${folder}${name}`] = [blockNamedBy(lane, name)];
  }

  const listed = affected(checkoutBox(), ['--list', '--settled', '--wide', ...SUITE_125.map((folder) => `${folder}helpers.ts`)]);
  assert.equal(listed.status, 0, `affected.mjs --list did not run in this checkout\n${listed.all}`);
  const blocks = listBlocks(listed.stdout);
  const placed = Object.fromEntries(Object.keys(wanted).map((file) => [file, blocksOf(blocks, file).map((block) => block.split(' ')[0])]));
  assert.deepEqual(placed, wanted, `affected.mjs --list does not put #125's jobs/, checks/ and probe/ files in the blocks their lane files name\n${listed.all}`);
});
