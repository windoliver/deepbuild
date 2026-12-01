import test from 'node:test';
import { join } from 'node:path';
import { CELL_SIZE_M, LOAD_RADIUS, MAP_SIDE, PACED_BORDER, PACES, PACING, UNLOAD_RADIUS, WALKER, activeByRule, bakeCall, squareMap, worldOf, writeCellDisk } from './fixtures.mjs';
import { CRITERION, bakeAnswer, blocked, brief, firstStepOffTheRule, must, readBake, withTemporaryFolder } from './helpers.mjs';
import { positionAfterStep } from './programs.mjs';
import { borderCrossings, cellKey, cellOfKey, cellOfPosition, cellsApart, keysOfActive, unloadsAndReloads } from './rule.mjs';

const ID = CRITERION[2];
const START_M = [37.5, 2, 37.5];
const named = (keys) => keys.join(', ') || 'none';

function judgeMustFailOneRadiusForLoadAndUnload(world, settledAt) {
  const oneRadius = activeByRule(PACING, world, { load: LOAD_RADIUS, unload: LOAD_RADIUS }).map(keysOfActive);
  const counted = unloadsAndReloads(oneRadius, settledAt);
  const twoRadii = unloadsAndReloads(activeByRule(PACING, world).map(keysOfActive), settledAt);
  if (counted.unloads === 0 || counted.reloads === 0 || counted.first === null || twoRadii.unloads !== 0 || twoRadii.reloads !== 0) {
    throw blocked(`this suite's own judge doesn't fail a streamer with one radius for load and unload on its pacing fixture: ${brief(counted)} and, with the two radii, ${brief(twoRadii)}`);
  }
  return counted;
}

test(`${ID} pacing back and forth 10 times across a cell border within load_radius < d <= unload_radius causes 0 cell unloads and 0 reloads after initial settle`, { timeout: 10 * 60_000 }, async (t) => {
  await withTemporaryFolder((folder) => {
    const world = worldOf(squareMap(MAP_SIDE));
    const dir = writeCellDisk(join(folder, 'cell-disk'), world);
    const tag = `${ID}: the pacing`;
    const paced = readBake(bakeAnswer(bakeCall(PACING, world, { dir, jitter_ms: 0, seed: 3969 }), tag), PACING.steps, tag);

    const strayed = paced.steps.find(({ step, position }) => JSON.stringify(position) !== JSON.stringify(positionAfterStep(PACING, step)));
    must(strayed === undefined, `${tag}: ${WALKER}.pos after step ${strayed?.step} is ${brief(strayed?.position)}, where the walker's program writes ${brief(strayed && positionAfterStep(PACING, strayed.step))}`);
    const [west, east] = [cellKey(PACED_BORDER.west), cellKey(PACED_BORDER.east)];
    const passes = borderCrossings([START_M, ...paced.steps.map(({ position }) => position)], CELL_SIZE_M)
      .filter(({ from, to }) => [`${west}>${east}`, `${east}>${west}`].includes(`${cellKey(from)}>${cellKey(to)}`));
    must(passes.length === 2 * PACES, `${tag}: the anchor the bake wrote crosses the border between ${west} and ${east} ${passes.length} times, where pacing back and forth ${PACES} times crosses it ${2 * PACES} times`);
    const settledAt = passes[0].step;
    const wrong = judgeMustFailOneRadiusForLoadAndUnload(world, settledAt);

    const keys = paced.steps.map(({ active }) => keysOfActive(active));
    const counted = unloadsAndReloads(keys, settledAt);
    must(counted.unloads === 0 && counted.reloads === 0, `${ID}: after the initial settle (step ${settledAt}, whose record first shows the anchor past the paced border) the pacing unloads ${counted.unloads} cells and reloads ${counted.reloads}, where the criterion's count is 0 and 0. Step ${counted.first?.step} is the first: it unloads ${named(counted.first?.unloaded ?? [])} and reloads ${named(counted.first?.reloaded ?? [])}`);

    const betweenTheRadii = paced.steps.slice(settledAt + 1).map(({ step }) => {
      const anchorCell = cellOfPosition(positionAfterStep(PACING, step - 1), CELL_SIZE_M);
      return keys[step].filter((key) => cellsApart(cellOfKey(key), anchorCell) > LOAD_RADIUS && cellsApart(cellOfKey(key), anchorCell) <= UNLOAD_RADIUS).length;
    });
    must(betweenTheRadii.length > 0 && Math.min(...betweenTheRadii) > 0, `${tag}: after the settle a step's active set holds as few as ${Math.min(...betweenTheRadii)} cells between the radii (load_radius ${LOAD_RADIUS} < d <= unload_radius ${UNLOAD_RADIUS} cells from the anchor's cell), so no cell is kept by the larger radius alone`);

    const off = firstStepOffTheRule(paced, activeByRule(PACING, world));
    must(off === null, `${tag}: the active cell set isn't the one the anchor array gives with load_radius ${LOAD_RADIUS} and unload_radius ${UNLOAD_RADIUS} (README: The rule). ${off?.said}`);
    t.diagnostic(`${passes.length} crossings of the border between ${west} and ${east}; settled at step ${settledAt} on ${keys[settledAt].length} cells, ${Math.min(...betweenTheRadii)} to ${Math.max(...betweenTheRadii)} of them between the radii; 0 unloads and 0 reloads after it. One radius for both: ${wrong.unloads} unloads and ${wrong.reloads} reloads, the first at step ${wrong.first.step}`);
  });
});
