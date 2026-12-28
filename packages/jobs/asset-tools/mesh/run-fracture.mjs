import { createHash } from 'node:crypto';
import { fracture } from './fracture.mjs';
import { serve } from './serve.mjs';

await serve('fracture', async (params, inputs) => {
  const made = await fracture(params, inputs.mesh);
  const asset = { source: createHash('sha256').update(inputs.mesh).digest('hex'), pieces: made.pieces, bonds: made.bonds };
  return { pieces: made.glb, fracture: Buffer.from(`${JSON.stringify(asset)}\n`), source: inputs.mesh };
});
