import { primitivesOf, readGlb, serve, writeGlb } from './glb.mjs';

await serve((_, { mesh, flat }) => {
  const laid = primitivesOf(readGlb(flat, 'the flat mesh'), 0);
  return { mesh: writeGlb([{ name: 'asset', primitives: primitivesOf(readGlb(mesh, 'the mesh'), 0).map(({ attributes, order }, k) => {
    const at = new Map();
    const sewn = order.map((v, i) => {
      const uv = laid[k].attributes.TEXCOORD_1[laid[k].order[i]];
      const key = `${v} ${uv}`;
      if (!at.has(key)) at.set(key, { index: at.size, v, uv });
      return at.get(key).index;
    });
    const rows = [...at.values()];
    return { order: sewn, attributes: { TEXCOORD_0: rows.map(() => [0, 0]), ...Object.fromEntries(Object.entries(attributes).map(([name, list]) => [name, rows.map(({ v }) => list[v])])), TEXCOORD_1: rows.map(({ uv }) => uv) } };
  }) }]) };
});
