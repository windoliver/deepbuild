import { isFlatShaded, shared } from './corners.mjs';
import { primitivesOf, readGlb, serve, writeGlb } from './glb.mjs';
import { cutter, trianglesIn } from './levels.mjs';
import { partsOf } from './parts.mjs';

const unshaded = ({ attributes: { NORMAL, ...worn }, ...rest }) => ({ ...rest, attributes: worn });

await serve(({ forward, triangles }, { mesh, lods }) => {
  const { name, parts } = partsOf(mesh, forward);
  let primitives = parts.flatMap((p) => p.primitives).map((p) => shared(isFlatShaded(p) ? unshaded(p) : p));
  if (triangles) {
    const glb = readGlb(lods, 'lods');
    const all = primitives.map((_, k) => k);
    const levels = cutter([primitives, ...glb.json.meshes.map((_, i) => primitivesOf(glb, i))]);
    while (trianglesIn(levels.now()) > triangles && levels.next(all) < Infinity) levels.cut(all);
    primitives = levels.now();
  }
  return { mesh: writeGlb([{ name, primitives: primitives.map(({ attributes, order }) => ({ attributes, order })) }]) };
});
