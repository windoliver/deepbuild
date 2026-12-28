import { describe, expect, it } from 'vitest';
import { cube, hashes, judged, KINDS, mergeBaseCheckout, run } from './helpers.ts';

const INPUTS = { 'plain-material': cube('plain-material'), 'no-material': cube('no-material') } as const;

describe('#5935.8fe51934 on a mesh with no texture, simplify, remesh and tangents write the merge base\'s bytes', () => {
  it.each(KINDS)('#5935.8fe51934 %s writes the same bytes as the merge base on a cube with a plain material and on one with none', async (kind) => {
    const base = mergeBaseCheckout();
    for (const [look, input] of Object.entries(INPUTS)) {
      const outputs = await run(kind, input);
      expect(hashes(outputs), `${kind} on the ${look} cube, beside the merge base's outputs`).toEqual(hashes(await run(kind, input, base)));
      expect(await judged(kind, input, outputs), `${kind} on the ${look} cube against its output checks`).toEqual({ status: 'done', check: '', reason: '' });
    }
  });
});
