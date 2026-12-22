import { serve, writeGlb } from './glb.mjs';
import { partsOf } from './parts.mjs';

await serve(({ forward }, { mesh }) => {
  const { name, parts } = partsOf(mesh, forward);
  return { mesh: writeGlb([{ name, primitives: parts.flatMap((p) => p.primitives).map(({ attributes, order }) => ({ attributes, order })) }]) };
});
