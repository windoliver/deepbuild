import test from 'node:test';
import { join } from 'node:path';
import { CELLS, CELL_SIZE_M, CHECKPOINT_EVERY, JITTER_MS, MAP_SIDE, TRAVERSE, WALKER, activeByRule, bakeCall, squareMap, worldOf, writeCellDisk } from './fixtures.mjs';
import { CRITERION, bakeAnswer, blocked, brief, firstStepOffTheRule, must, readBake, withTemporaryFolder } from './helpers.mjs';
import { positionAfterStep } from './programs.mjs';
import { borderCrossings, firstDifference } from './rule.mjs';

const ID = CRITERION[1];
const DISK_SEED = 3969;
const START_M = [37.5, 2, 37.5];

const stepsWhoseSetChanges = (byRule) => byRule.flatMap((set, step) => (step > 0 && JSON.stringify(set) !== JSON.stringify(byRule[step - 1]) ? [step] : []));

function judgeMustFailACellEnteringOneStepLate(byRule) {
  const asBake = (sets) => ({ steps: sets.map((active, step) => ({ step, active, cellsDeepHash: null, itemHashes: {}, arrays: {} })), checkpoints: [] });
  const changes = stepsWhoseSetChanges(byRule);
  const oneStepLate = byRule.map((set, step) => (step === changes[0] ? byRule[step - 1] : set));
  const found = firstDifference(asBake(oneStepLate), asBake(byRule));
  if (changes.length !== TRAVERSE.borders || found?.step !== changes[0] || found.what !== 'active cell set' || firstDifference(asBake(byRule), asBake(byRule)) !== null) {
    throw blocked(`this suite's own judge doesn't name step ${changes[0]}, the first of the rule's ${changes.length} set changes, for a cell that enters one step late: ${brief(found)}`);
  }
}

test(`${ID} traversing 12 cell borders across a 16 x 16 cell fixture over 3,600 steps produces byte-identical active cell sets and full-state hashes with and without 20 ms artificial disk jitter`, { timeout: 10 * 60_000 }, async (t) => {
  await withTemporaryFolder((folder) => {
    const world = worldOf(squareMap(MAP_SIDE));
    const dir = writeCellDisk(join(folder, 'cell-disk'), world);
    const byRule = activeByRule(TRAVERSE, world);
    judgeMustFailACellEnteringOneStepLate(byRule);

    const quietTag = `${ID}: the traverse with cell_disk.jitter_ms 0`;
    const quiet = readBake(bakeAnswer(bakeCall(TRAVERSE, world, { dir, jitter_ms: 0, seed: DISK_SEED }), quietTag), TRAVERSE.steps, quietTag);

    const strayed = quiet.steps.find(({ step, position }) => JSON.stringify(position) !== JSON.stringify(positionAfterStep(TRAVERSE, step)));
    must(strayed === undefined, `${quietTag}: ${WALKER}.pos after step ${strayed?.step} is ${brief(strayed?.position)}, where the walker's program writes ${brief(strayed && positionAfterStep(TRAVERSE, strayed.step))}: a step of the anchor's item ran other than once, in order`);
    const crossings = borderCrossings([START_M, ...quiet.steps.map(({ position }) => position)], CELL_SIZE_M);
    const borders = crossings.reduce((n, crossing) => n + crossing.borders, 0);
    must(borders === TRAVERSE.borders && world.mapCells.length === 256 && quiet.steps.length === 3600, `${quietTag}: the anchor the bake wrote traverses ${borders} cell borders of a map of ${world.mapCells.length} cells over ${quiet.steps.length} steps, where the criterion's fixture is 12 borders, 16 x 16 cells and 3,600 steps`);

    const off = firstStepOffTheRule(quiet, byRule);
    must(off === null, `${quietTag}: the active cell set isn't the one the anchor array gives (README: The rule). ${off?.said}. The anchor crosses its borders with the positions steps ${crossings.map(({ step }) => step - 1).join(', ')} write, and each crossing first moves the set in the record of the step after`);

    const sameHashAcrossAChange = stepsWhoseSetChanges(byRule).find((step) => quiet.steps[step].cellsDeepHash === quiet.steps[step - 1].cellsDeepHash);
    must(sameHashAcrossAChange === undefined, `${quietTag}: the ${CELLS} item's full-state hash is ${quiet.steps[sameHashAcrossAChange]?.cellsDeepHash} at steps ${sameHashAcrossAChange - 1} and ${sameHashAcrossAChange}, whose active sets differ: it doesn't cover the active set`);
    const walkerCheckpoints = quiet.checkpoints.filter(({ item, deep_hash }) => item === WALKER && /^[0-9a-f]{16}$/.test(String(deep_hash)));
    must(walkerCheckpoints.length >= TRAVERSE.steps / CHECKPOINT_EVERY, `${quietTag}: the bake holds ${walkerCheckpoints.length} checkpoints of ${WALKER} with a full-state hash, where one every ${CHECKPOINT_EVERY} steps is ${TRAVERSE.steps / CHECKPOINT_EVERY} or more: ${brief(quiet.checkpoints.slice(0, 3))}`);

    const jitteredTag = `${ID}: the traverse with cell_disk.jitter_ms ${JITTER_MS}`;
    const jittered = readBake(bakeAnswer(bakeCall(TRAVERSE, world, { dir, jitter_ms: JITTER_MS, seed: DISK_SEED }), jitteredTag), TRAVERSE.steps, jitteredTag);
    const first = firstDifference(jittered, quiet);
    must(first === null, `${ID}: with ${JITTER_MS} ms of disk jitter the bake isn't byte for byte the bake without it: step ${first?.step} is the first whose ${first?.what} differs: ${brief(first?.a, 500)} with the jitter and ${brief(first?.b, 500)} without`);
    must(Number.isSafeInteger(jittered.late) && jittered.late > 0, `${jitteredTag}: meters.${CELLS}["cells.late"] is ${brief(jittered.late)} (meters: ${brief(jittered.meters, 300)}): no read was late, so nothing shows a step was held for a document still on the disk, and the equal bakes prove nothing about the disk's timing`);
    t.diagnostic(`12 borders at the positions of steps ${crossings.map(({ step }) => step - 1).join(', ')}; ${quiet.steps.length} steps and ${quiet.checkpoints.length} checkpoints equal with and without ${JITTER_MS} ms of jitter; cells.late ${jittered.late} with it and ${brief(quiet.late)} without`);
  });
});
