import test from 'node:test';
import { join } from 'node:path';
import { CELLS, JITTER_MS, MAP_SIDE, TRAVERSE, activeByRule, bakeCall, squareMap, worldOf, writeCellDisk } from './fixtures.mjs';
import { CRITERION, PLANTED_STREAMER, bakeAnswer, brief, firstStepOffTheRule, lateCellSteps, must, readBake, withTemporaryFolder } from './helpers.mjs';
import { cellKey, firstDifference, keysOfActive } from './rule.mjs';

const ID = CRITERION[4];
const DISK_SEED = 3969;
const WHAT_CRITERION_1_NAMES = ['active cell set', "the cells item's full-state hash"];

const besideTheCellsItem = (bake) => ({
  steps: bake.steps.map((record) => ({ ...record, active: null, cellsDeepHash: null })),
  checkpoints: bake.checkpoints.filter(({ item }) => item !== CELLS),
});
function activationsByRule(byRule) {
  const keys = byRule.map((set) => set.map(({ cell }) => cellKey(cell)));
  return keys.flatMap((now, step) => now.filter((key) => step === 0 || !keys[step - 1].includes(key)).map((key) => ({ step, key })));
}

test(`${ID} planted: a streamer that commits loaded cells on async IO completion fails criterion 1 under disk jitter, at the first step whose active set or hash differs`, { timeout: 10 * 60_000 }, async (t) => {
  await withTemporaryFolder((folder) => {
    const world = worldOf(squareMap(MAP_SIDE));
    const dir = writeCellDisk(join(folder, 'cell-disk'), world);
    const byRule = activeByRule(TRAVERSE, world);
    const planted = (jitter_ms) => {
      const tag = `${ID}: the traverse on deep-logic --planted ${PLANTED_STREAMER} with cell_disk.jitter_ms ${jitter_ms}`;
      return readBake(bakeAnswer(bakeCall(TRAVERSE, world, { dir, jitter_ms, seed: DISK_SEED }), tag, [PLANTED_STREAMER]), TRAVERSE.steps, tag);
    };
    const quiet = planted(0);
    const jittered = planted(JITTER_MS);

    const offWithout = firstStepOffTheRule(quiet, byRule);
    must(offWithout === null, `${ID}: with cell_disk.jitter_ms 0 no read is delayed, and the planted streamer's active set still isn't the one the anchor array gives: ${offWithout?.said}. It loads nothing, or its fault is more than the step a delayed read's cell enters`);

    const first = firstDifference(jittered, quiet);
    must(first !== null, `${ID}: criterion 1's judge passes the planted streamer ${PLANTED_STREAMER}: its ${TRAVERSE.steps} steps and ${quiet.checkpoints.length} checkpoints are byte for byte the same with ${JITTER_MS} ms of disk jitter and without, so the jitter never moved the step a cell enters`);
    must(WHAT_CRITERION_1_NAMES.includes(first.what), `${ID}: the planted streamer fails criterion 1 at step ${first.step} on ${first.what}, not on its active cell set or its full-state hash: it changes more than the step a cell enters`);
    const beside = firstDifference(besideTheCellsItem(jittered), besideTheCellsItem(quiet));
    must(beside === null, `${ID}: the planted streamer changes more than its cells item: step ${beside?.step} is the first whose ${beside?.what} differs with ${JITTER_MS} ms of jitter and without (${brief(beside?.a, 300)} against ${brief(beside?.b, 300)})`);

    const off = firstStepOffTheRule(jittered, byRule);
    must(off !== null && off.missing.length > 0, `${ID}: under ${JITTER_MS} ms of jitter the planted streamer's active set never lacks a cell at the step the anchor array activates it: ${off?.said ?? 'every step holds the set the rule gives'}`);
    const activations = activationsByRule(byRule);
    const enteredAtTheirStep = activations.filter(({ step, key }) => (keysOfActive(jittered.steps[step].active) ?? []).includes(key));
    must(enteredAtTheirStep.length === 0, `${ID}: under ${JITTER_MS} ms of jitter the planted streamer's active set holds cell ${enteredAtTheirStep[0]?.key} at step ${enteredAtTheirStep[0]?.step}, the step the anchor array activates it, as it does for ${enteredAtTheirStep.length} of the traverse's ${activations.length} activations: it held those steps for their delayed reads, where it starts a read and goes on without it`);

    const cell = off.missing[0];
    const joinedAt = jittered.steps.findIndex(({ step, active }) => step > off.step && (keysOfActive(active) ?? []).includes(cell));
    t.diagnostic(`criterion 1 fails on ${PLANTED_STREAMER}: step ${first.step} is the first whose ${first.what} differs between the jittered bake and the one without (${brief(first.a, 160)} against ${brief(first.b, 160)}); under jitter none of the rule's ${activations.length} activations is in the set at its step, and without jitter each is. Readings of this machine and this draw, which no assertion reads: cells are missing at ${lateCellSteps(jittered, byRule)} (step, cell) places under jitter, and cell ${cell}, missing at step ${off.step}, ${joinedAt > off.step ? `joins at step ${joinedAt}` : 'joins at no later step of the bake'}`);
  });
});
