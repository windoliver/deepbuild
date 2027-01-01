import { describe, expect, it } from 'vitest';
import { t26 } from '../1721/helpers.ts';
import { ASSET_IDS, meshOfOneMib, put } from '../1790/fixture.ts';
import { OTHER_SOURCE_SEED, withHashReplaced } from '../1790-stale/fixture.ts';
import { CLEAN, CRITERIA, TIMEOUT, staleRow, useShows } from './helpers.ts';
import {
  CHAIN_IN_RUN_ORDER, chainDocument, chainSourcesIn, evidenceOf, installStubMesh, runChain, runChainJob, sceneWithItsJobRun, staleShown, stubRunsStarted, useWorld,
  type ChainMade,
} from './hub.ts';

const shows = useShows([CLEAN]);
const world = useWorld('first');

describe('the jobs a running hub lists and runs', () => {
  it(`${CRITERIA.chain} in closure.chain deep_show's reply lists 3 jobs in the order they must run after the first source is swapped, 2 after the first job's new output has entered, and 0 after all three, and a second pass of the three jobs starts 0 processes`, async () => {
    shows.bin(CLEAN);
    const w = world();
    await installStubMesh(w);
    const qualifying = await stubRunsStarted(w);
    const { first, other } = chainSourcesIn(evidenceOf(w));
    const doc = t26.ulid();
    const made = await runChain(w, first);
    const asShown = await staleShown(w, doc, chainDocument(first, made), 'closure.chain as first shown');
    const swapped = chainDocument(other, made);
    const afterSwap = await staleShown(w, doc, swapped, 'closure.chain with its first source swapped');

    const firstEntered: ChainMade = { ...made, plate_mesh: await runChainJob(w, 'plate_mesh', other) };
    const withFirst = chainDocument(other, firstEntered);
    const afterFirst = await staleShown(w, doc, withFirst, 'closure.chain after the first job\'s new output entered');
    const secondEntered: ChainMade = { ...firstEntered, hull_mesh: await runChainJob(w, 'hull_mesh', firstEntered.plate_mesh.sha256) };
    await staleShown(w, doc, chainDocument(other, secondEntered), 'closure.chain after the second job\'s new output entered');
    const allEntered: ChainMade = { ...secondEntered, trim_mesh: await runChainJob(w, 'trim_mesh', secondEntered.hull_mesh.sha256) };
    const afterAll = await staleShown(w, doc, chainDocument(other, allEntered), 'closure.chain after all three new outputs entered');
    for (const id of CHAIN_IN_RUN_ORDER) expect(allEntered[id].sha256, `${id} changes when its input does`).not.toBe(made[id].sha256);

    const ran = await stubRunsStarted(w);
    expect(await runChain(w, other), 'the second pass answers the same three outputs').toEqual(allEntered);
    const secondPass = await stubRunsStarted(w) - ran;
    expect({ asShown, afterSwap, afterFirst, afterAll, firstRuns: ran - qualifying, secondPass }, 'the stale list of each reply, and the job processes started').toEqual({
      asShown: [],
      afterSwap: CHAIN_IN_RUN_ORDER.map((id) => staleRow(swapped, id)),
      afterFirst: CHAIN_IN_RUN_ORDER.slice(1).map((id) => staleRow(withFirst, id)),
      afterAll: [],
      firstRuns: 6,
      secondPass: 0,
    });
  }, TIMEOUT);

  it(`${CRITERIA.swappedBack} in closure.scene the reply that puts the first bytes back after the swap lists no job, and the hub starts 0 job processes from the swap on`, async () => {
    shows.bin(CLEAN);
    const w = world();
    await installStubMesh(w);
    const qualifying = await stubRunsStarted(w);
    const { document, source } = await sceneWithItsJobRun(w);
    const ran = await stubRunsStarted(w);
    const swapped = withHashReplaced(document, source, put(evidenceOf(w), meshOfOneMib(OTHER_SOURCE_SEED)));
    const doc = t26.ulid();
    const asShown = await staleShown(w, doc, document, 'closure.scene as first shown');
    const afterSwap = await staleShown(w, doc, swapped, 'closure.scene with its source mesh swapped');
    const afterSwapBack = await staleShown(w, doc, document, 'closure.scene with the first bytes swapped back');
    const sinceTheJob = await stubRunsStarted(w) - ran;
    expect({ asShown, afterSwap, afterSwapBack, firstRuns: ran - qualifying, sinceTheJob }, 'the stale list of each reply, and the job processes started').toEqual({
      asShown: [], afterSwap: [staleRow(swapped, ASSET_IDS.made)], afterSwapBack: [], firstRuns: 1, sinceTheJob: 0,
    });
  }, TIMEOUT);
});
