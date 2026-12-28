import { describe, expect, it } from 'vitest';
import { HD, focalPx, select } from './formula.ts';
import { ITEM, TIMEOUT, chunkRow, frameAt, framesOf, meshItem, probed, refusedWith, requireMetal, runGpu, sceneDoc, shown, useBin, useFolder, viewCall } from './helpers.ts';
import { CHAIN, MISDECLARED, MOST_ROWS, ORDER, OUTSIDE, POSES, THREE_LEVEL, chain, childOverParent, pointRows, threeLevel, vertexOutside } from './trees.ts';

const gpu = useBin('deep-gpu');
const folder = useFolder();
const SAMPLING = 0.01;

describe('#199.e332f565 the probe refuses a child that isn\'t finer and a payload outside its bounds', () => {
  it('#199.e332f565 a child of 5 m under a parent of 4 m is refused with chunks.order naming the child, and the same tree with the child at 2 m is accepted', () => {
    const dir = folder();
    refusedWith(probed(gpu(), dir, dir, childOverParent(dir)), 'chunks.order', ORDER.childId, 'the tree whose child declares 5 m under 4 m');
    expect(probed(gpu(), dir, dir, childOverParent(dir, 2)), 'the same tree with the child at 2 m').toBeNull();
  }, TIMEOUT);

  it('#199.e332f565 a payload with a vertex 1 m outside its chunk\'s bounds is refused with chunks.bounds naming the chunk, and the same payload inside them is accepted', () => {
    const dir = folder();
    refusedWith(probed(gpu(), dir, dir, vertexOutside(dir)), 'chunks.bounds', OUTSIDE.chunkId, 'the tree whose child\'s payload has a vertex 1 m past its bounds');
    expect(probed(gpu(), dir, dir, vertexOutside(dir, 0)), 'the same tree with the vertex on its bounds').toBeNull();
  }, TIMEOUT);
});

describe('#199.02900429 a point chunk holds at most 65,536 rows', () => {
  it('#199.02900429 a point chunk of 65,537 rows is refused at probe, naming it, and one of 65,536 rows is accepted', () => {
    const dir = folder();
    const over = probed(gpu(), dir, dir, pointRows(dir, MOST_ROWS + 1));
    expect(over === null ? 'accepted' : over.chunk, `the chunk of 65,537 rows: ${over?.said ?? ''}`).toBe(0);
    expect(probed(gpu(), dir, dir, pointRows(dir, MOST_ROWS)), 'the chunk of 65,536 rows').toBeNull();
  }, TIMEOUT);
});

describe('#199.17da2a78 a declared error is checked against the measured one', () => {
  it('#199.17da2a78 a root declaring 0.5 m where the probe measures 8 m is refused with chunks.error, naming the root and both errors, and no view draws that tree', () => {
    const dir = folder();
    const tree = threeLevel(dir, MISDECLARED.errors, MISDECLARED.heights);
    const refusal = refusedWith(probed(gpu(), dir, dir, tree), 'chunks.error', THREE_LEVEL.root, 'the tree whose root declares 0.5 m over children 8 m away');
    expect(refusal.declared, `the declared error: ${refusal.said}`).toBe(0.5);
    expect(Math.abs((refusal.measured ?? NaN) - MISDECLARED.measured), `the measured error against 8 m: ${refusal.said}`).toBeLessThanOrEqual(MISDECLARED.measured * SAMPLING);
    const doc = sceneDoc('misdeclared', { items: { [ITEM]: meshItem(tree.sha) }, eye: POSES[4]!, target: [0, 0, 0], far: 40_000 });
    const [reply] = runGpu(gpu(), dir, [viewCall(dir, { doc, store: dir, frames: 1 })]);
    expect(JSON.stringify(reply), `the view of the refused tree: ${shown(reply)}`).toContain('chunks.error');
    expect(reply!['frames'] ?? [], 'the frames drawn from the refused tree').toEqual([]);
  }, TIMEOUT);

  it('#199.17da2a78 the planted probe that takes the declared errors lets the root alone draw at every pose of the selection fixture, and fails the refusal, naming the root', () => {
    requireMetal();
    const dir = folder();
    const tree = threeLevel(dir, MISDECLARED.errors, MISDECLARED.heights);
    const focal = focalPx(HD);
    expect(POSES.map((pose) => select(tree.tree, pose, focal).selected), 'the formula on the declared errors').toEqual(POSES.map(() => [THREE_LEVEL.root]));
    const accepted = probed(gpu(), dir, dir, tree, 'chunks_probe_trusts_declared');
    const failures = accepted?.code === 'chunks.error' && accepted.chunk === THREE_LEVEL.root ? [] : [`chunk ${THREE_LEVEL.root}, the root, declares 0.5 m where 8 m is measured and isn't refused with chunks.error`];
    expect(failures.length, 'the refusal check fails the planted probe').toBe(1);
    expect(failures[0]).toContain(`chunk ${THREE_LEVEL.root}`);
    const calls = POSES.map((pose, n) => viewCall(dir, { doc: sceneDoc(`misdeclared-pose-${n + 1}`, { items: { [ITEM]: meshItem(tree.sha) }, eye: pose, target: [0, 0, 0], far: 40_000 }), store: dir, frames: 1 }));
    const replies = runGpu(gpu(), dir, calls, 'chunks_probe_trusts_declared');
    const drawn = POSES.map((_, n) => chunkRow(frameAt(framesOf(replies[n]!, `pose ${n + 1}`), 0, `pose ${n + 1}`), ITEM, `pose ${n + 1}`).drawn);
    expect(drawn, 'what the planted probe lets draw at the five poses').toEqual(POSES.map(() => [THREE_LEVEL.root]));
  }, TIMEOUT);
});

describe('#199.d4badf3e a declared error covers its measured error plus its children\'s largest', () => {
  it('#199.d4badf3e a chain declared 2.0, 2.1 and 2.2 m whose levels each measure 2 m from their children is refused at the root with chunks.error, naming it', () => {
    const dir = folder();
    const refusal = refusedWith(probed(gpu(), dir, dir, chain(dir)), 'chunks.error', CHAIN.root, 'the chain of 2.2 m over 2.1 m over 2.0 m, each 2 m from its child');
    expect(refusal.declared, `the root's declared error: ${refusal.said}`).toBeCloseTo(2.2, 5);
    expect(refusal.measured ?? NaN, `the root's measured error, 2 m from its child: ${refusal.said}`).toBeGreaterThanOrEqual(CHAIN.measured * (1 - SAMPLING));
  }, TIMEOUT);
});
