import { describe, expect, it } from 'vitest';
import { AC, GUIDED, TIMEOUT, integrateLobes, none, renderTrees, sub, treeDifferences, useDir, useGpu, type Guiding } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const DEFAULTS: Guiding = { train_samples: 16, max_nodes: 32_768, bsdf_fraction: 0.5 };
const SMALL = 64;

const frame15 = (name: string, guiding: Guiding) => renderTrees(gpu(), sub(dir(), name), { ...GUIDED, guiding, from: 15 }).get(15)!;

describe(`${AC[3]} the guiding tree is bounded and its lobes are distributions`, () => {
  it(`${AC[3]} left at its defaults the tree is that of train_samples 16, max_nodes 32,768 and bsdf_fraction 0.5, within 32,768 nodes`, () => {
    const left = frame15('defaults left out', {}); const stated = frame15('defaults stated', DEFAULTS);
    none(treeDifferences(left, stated, 'frame 15 with guiding {} against the stated defaults', true), 'the defaults');
    expect(left.frameHash, 'guiding {} and the stated defaults render one frame').toBe(stated.frameHash);
    expect(frame15('8 training samples', { ...DEFAULTS, train_samples: 8 }).tree, 'train_samples 8 builds another tree than 16').not.toBe(stated.tree);
    expect(frame15('bsdf fraction 0.25', { ...DEFAULTS, bsdf_fraction: 0.25 }).frameHash, 'bsdf_fraction 0.25 renders another frame than 0.5').not.toBe(stated.frameHash);
    expect(left.nodes, 'the default tree holds at least one node').toBeGreaterThan(0);
    expect(left.nodes, 'the default tree stays within 32,768 nodes').toBeLessThanOrEqual(32_768);
  }, TIMEOUT);

  it(`${AC[3]} max_nodes ${SMALL} bounds a tree that would otherwise grow past ${SMALL} nodes`, () => {
    const free = frame15('max nodes 32768', DEFAULTS); const bounded = frame15(`max nodes ${SMALL}`, { ...DEFAULTS, max_nodes: SMALL });
    expect(free.nodes, `the room's tree grows past ${SMALL} nodes under the default bound`).toBeGreaterThan(SMALL);
    expect(bounded.nodes, `the tree stays within max_nodes ${SMALL}`).toBeLessThanOrEqual(SMALL);
    expect(bounded.nodes, 'the bounded tree holds at least one node').toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[3]} every directional lobe pdf of frame 15's tree integrates to 1.0 within 1e-4`, () => {
    const guiding = { ...DEFAULTS, max_nodes: SMALL };
    const rendered = frame15('the final', guiding);
    const lobes = integrateLobes(gpu(), sub(dir(), 'the probe'), { ...GUIDED, guiding, from: 15 }, 15);
    expect(lobes.tree, 'the probe reads the tree the final built').toBe(rendered.tree);
    expect(lobes.nodes, 'the probed tree stays within max_nodes').toBeLessThanOrEqual(SMALL);
    expect(lobes.notFinite, 'every lobe pdf is finite and not negative in every direction').toBe(0);
    none(lobes.integrals.flatMap((v, l) => (Math.abs(v - 1) <= 1e-4 ? [] : [`lobe ${l} integrates to ${v}, ${Math.abs(v - 1).toExponential(2)} off 1.0`])), 'the lobes of frame 15');
  }, TIMEOUT);
});
