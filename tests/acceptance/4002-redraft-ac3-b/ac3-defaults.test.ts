import { describe, expect, it } from 'vitest';
import { AC3, TIMEOUT, none, renderTrees, sub, treeDifferences, useDir, useGpu, type Guiding } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const DEFAULTS: Guiding = { train_samples: 16, max_nodes: 32_768, bsdf_fraction: 0.5 };

const frame15 = (name: string, guiding: Guiding) => renderTrees(gpu(), sub(dir(), name), { guiding, from: 15, frames: 1 }).get(15);

describe(`${AC3} the guiding tree is bounded by max_nodes`, () => {
  it(`${AC3} left at its defaults the tree is that of train_samples 16, max_nodes 32,768 and bsdf_fraction 0.5, within 32,768 nodes`, () => {
    const left = frame15('defaults left out', {}); const stated = frame15('defaults stated', DEFAULTS);
    none(treeDifferences(left, stated, 'frame 15 with guiding {} against the stated defaults'), 'the defaults');
    expect(frame15('8 training samples', { ...DEFAULTS, train_samples: 8 })?.tree, 'train_samples 8 builds another tree than 16').not.toBe(stated?.tree);
    expect(left?.nodes, 'the default tree holds at least one node').toBeGreaterThan(0);
    expect(left?.nodes, 'the default tree stays within 32,768 nodes').toBeLessThanOrEqual(32_768);
  }, TIMEOUT);
});
