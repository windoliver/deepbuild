import { describe, expect, it } from 'vitest';
import { MULTIPLY, PROBES, STACK, TAG, mergeExpected, type Sprite } from './fixtures.ts';
import { TIMEOUT, frameImage, imported, namedIn, none, probeProblems, stated } from './helpers.ts';

const want = mergeExpected(STACK, 0);
const changed = (layer: string, change: Partial<Sprite['layers'][number]>): Sprite => ({ ...STACK, layers: STACK.layers.map((l) => (l.name === layer ? { ...l, ...change } : l)) });

describe('AC1 #2378.608e3e02 merge draws the visible image layers by their opacity and mode', () => {
  it('AC1 #2378.608e3e02 with merge, the four probes of the stack\'s frame 1 (base; hidden; reference guide; half at 50%; shade/mul multiply inside shade at 80%) equal within one code a channel the values computed in f64 from the layers\' colors by the formulas groups use', () => {
    console.log(`the fixture states: ${stated(STACK, want, PROBES).map(({ probe: p, value }) => `probe ${p.n} (${p.x}, ${p.y}) ${value.map((c) => c.toFixed(3)).join(',')}`).join('; ')}`);
    expect(STACK.layers.map((l) => l.name), 'the fixture: base, hidden, half, the group shade holding mul, and the reference guide, bottom to top').toEqual(['base', 'hidden', 'half', 'shade', 'mul', 'guide']);
    none(probeProblems(STACK, frameImage(imported(STACK, 'merge'), TAG, 0), want, PROBES), 'each probe of the merged frame 1 equals the fixture\'s value');
  }, TIMEOUT);

  it('AC1 #2378.608e3e02 planted merges_hidden changes the first probe to the hidden layer\'s color, and the probe check fails naming the layer hidden', () => {
    const frame = frameImage(imported(STACK, 'merge', 'merges_hidden'), TAG, 0);
    const withHidden = changed('hidden', { visible: true });
    none(probeProblems(withHidden, frame, mergeExpected(withHidden, 0), PROBES.slice(0, 1)), 'the planted importer merges the hidden layer at probe 1');
    namedIn(probeProblems(STACK, frame, want, PROBES), [/^probe 1\b/, /\bhidden\b/], 'the probe check on planted merges_hidden');
    none(probeProblems(STACK, frameImage(imported(STACK, 'merge'), TAG, 0), want, PROBES), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);

  it('AC1 #2378.608e3e02 planted multiply_as_normal changes the third probe to mul drawn normally, and the probe check fails naming the mode multiply', () => {
    expect(STACK.layers.find((l) => l.name === 'mul')?.blend, 'the fixture: mul blends by multiply').toBe(MULTIPLY);
    const frame = frameImage(imported(STACK, 'merge', 'multiply_as_normal'), TAG, 0);
    const asNormal = changed('mul', { blend: 0 });
    none(probeProblems(asNormal, frame, mergeExpected(asNormal, 0), PROBES.slice(2, 3)), 'the planted importer draws mul normally at probe 3');
    namedIn(probeProblems(STACK, frame, want, PROBES), [/^probe 3\b/, /\bmultiply\b/], 'the probe check on planted multiply_as_normal');
    none(probeProblems(STACK, frameImage(imported(STACK, 'merge'), TAG, 0), want, PROBES), 'the right importer passes the check the planted one fails');
  }, TIMEOUT);
});
