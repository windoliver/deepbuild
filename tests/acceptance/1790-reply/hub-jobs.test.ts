import { describe, expect, it } from 'vitest';
import { t26 } from '../1721/helpers.ts';
import { ASSET_IDS } from '../1790/fixture.ts';
import { CLEAN, CRITERIA, TIMEOUT, staleRow, useShows } from './helpers.ts';
import {
  CHAIN_IN_RUN_ORDER, chainDocument, chainSourcesIn, evidenceOf, installStubMesh, runChain, runChainJob, sceneAndItsSwap, staleShown, stubRunsStarted, useWorld,
  type ChainMade,
} from './hub.ts';

const shows = useShows([CLEAN]);
const world = useWorld('first');

describe('the jobs a running hub lists and runs', () => {
  it(`${CRITERIA.chain} in closure.chain deep_show's reply lists 3 jobs in the order they must run after the first source is swapped, 2 after the first job's new output has entered, and 0 after all three`, async () => {
    shows.bin(CLEAN);
    const w = world();
    await installStubMesh(w);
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
    expect({ asShown, afterSwap, afterFirst, afterAll }, 'the stale list of each reply').toEqual({
      asShown: [],
      afterSwap: CHAIN_IN_RUN_ORDER.map((id) => staleRow(swapped, id)),
      afterFirst: CHAIN_IN_RUN_ORDER.slice(1).map((id) => staleRow(withFirst, id)),
      afterAll: [],
    });
  }, TIMEOUT);

  it(`${CRITERIA.chain} once all three new outputs of closure.chain have entered the document, a second pass that asks deep_job for the same three jobs starts 0 processes`, async () => {
    shows.bin(CLEAN);
    const w = world();
    await installStubMesh(w);
    const installed = await stubRunsStarted(w);
    const { first, other } = chainSourcesIn(evidenceOf(w));
    const doc = t26.ulid();
    await staleShown(w, doc, chainDocument(first, await runChain(w, first)), 'closure.chain as first shown');
    const made = await runChain(w, other);
    await staleShown(w, doc, chainDocument(other, made), 'closure.chain after all three new outputs entered');
    const ran = await stubRunsStarted(w);
    expect(await runChain(w, other), 'the second pass answers the same three outputs').toEqual(made);
    const secondPass = await stubRunsStarted(w) - ran;
    expect({ firstRuns: ran - installed, secondPass }, 'the job processes started').toEqual({ firstRuns: 6, secondPass: 0 });
  }, TIMEOUT);

  it(`${CRITERIA.swappedBack} in closure.scene the reply that puts the first bytes back after the swap lists no job`, async () => {
    shows.bin(CLEAN);
    const w = world();
    await installStubMesh(w);
    const { document, swapped } = await sceneAndItsSwap(w);
    const doc = t26.ulid();
    const asShown = await staleShown(w, doc, document, 'closure.scene as first shown');
    const afterSwap = await staleShown(w, doc, swapped, 'closure.scene with its source mesh swapped');
    const afterSwapBack = await staleShown(w, doc, document, 'closure.scene with the first bytes swapped back');
    expect({ asShown, afterSwap, afterSwapBack }, 'the stale list of each reply').toEqual({ asShown: [], afterSwap: [staleRow(swapped, ASSET_IDS.made)], afterSwapBack: [] });
  }, TIMEOUT);

  it(`${CRITERIA.swappedBack} in closure.scene the hub starts 0 job processes when the source is swapped and 0 when the first bytes are put back`, async () => {
    shows.bin(CLEAN);
    const w = world();
    await installStubMesh(w);
    const installed = await stubRunsStarted(w);
    const { document, swapped } = await sceneAndItsSwap(w);
    const firstRuns = await stubRunsStarted(w) - installed;
    const doc = t26.ulid();
    await staleShown(w, doc, document, 'closure.scene as first shown');
    const shown = await stubRunsStarted(w);
    await staleShown(w, doc, swapped, 'closure.scene with its source mesh swapped');
    const swappedIn = await stubRunsStarted(w);
    await staleShown(w, doc, document, 'closure.scene with the first bytes swapped back');
    const swappedBack = await stubRunsStarted(w);
    expect({ firstRuns, atTheSwap: swappedIn - shown, atTheSwapBack: swappedBack - swappedIn }, 'the job processes started').toEqual({ firstRuns: 1, atTheSwap: 0, atTheSwapBack: 0 });
  }, TIMEOUT);
});
