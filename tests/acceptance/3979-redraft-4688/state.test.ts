import { afterAll, describe, expect, it } from 'vitest';
import { ASKERS, ID, QUERIES, SHAPES, STEPS, STEP_K, TEST_TIMEOUT, askedRunGaps, askersOf, deepShow, dropBinaries, levelWorld, runLevel, shapeCount, show } from './helpers.ts';

afterAll(dropBinaries);

describe(`${ID} two concurrent logic items' synchronous queries in step k leave the physics world as it was`, () => {
  it(`${ID} two items issuing ${QUERIES} synchronous queries each in step k on a 2,000-shape level change 0 physics state bits`, () => {
    expect(shapeCount(levelWorld()), 'the level holds 2,000 shapes').toBe(SHAPES);
    const bin = deepShow('debug');
    const asking = runLevel(bin, askersOf(QUERIES), 'the asking run');
    const quiet = runLevel(bin, askersOf(0), 'the quiet run');
    const gaps = askedRunGaps(asking, 'the asking run');
    if (quiet.traps.length) gaps.push(`the quiet run: traps ${show(quiet.traps).slice(0, 600)}`);
    for (const id of ASKERS) if (quiet.steps[STEP_K]?.asked[id] !== 0) gaps.push(`the quiet run: ${id} asked ${quiet.steps[STEP_K]?.asked[id]} queries, not 0`);
    for (let k = 0; k < STEPS; k++) {
      for (const id of ASKERS) {
        if (k !== STEP_K && asking.steps[k]?.queryNs[id] !== 0) gaps.push(`the asking run: step ${k}'s query_ns.${id} is ${asking.steps[k]?.queryNs[id]}, though it asked nothing`);
      }
      const a = asking.steps[k]?.worldHash;
      const q = quiet.steps[k]?.worldHash;
      if (a === undefined || a === null) gaps.push(`the asking run: step ${k} records no state hash of the world it read`);
      else if (show(a) !== show(q)) gaps.push(`step ${k}: the world's state hash is ${show(a)} with ${2 * QUERIES} queries in step ${STEP_K}, ${show(q)} with none`);
    }
    expect(gaps, gaps.slice(0, 30).join('\n')).toEqual([]);
  }, TEST_TIMEOUT);
});
