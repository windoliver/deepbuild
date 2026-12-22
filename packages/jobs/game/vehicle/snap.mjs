import { primitivesOf, readGlb, serve, writeGlb } from './glb.mjs';
import { span } from './parts.mjs';

const powerOver = (x) => 2 ** Math.ceil(Math.log2(x));

await serve(({ primitives }, { mesh }) => {
  const all = primitivesOf(readGlb(mesh, 'the mesh'), 0);
  const parts = primitives ? primitives.map((k) => all[k]) : all;
  const across = (points) => [0, 1, 2].map((k) => { const [lo, hi] = span(points, k); return hi - lo; });
  const grid = powerOver(Math.hypot(...across(parts.flatMap((p) => p.attributes.POSITION)))) / 2 ** 19;
  return { mesh: writeGlb([{ name: 'asset', primitives: parts.map(({ attributes, order }) => {
    const at = attributes.POSITION.map((p) => p.map((x) => Math.round(x / grid) * grid));
    const corner = [span(at, 0)[0] + powerOver(Math.max(...across(at))), at[0][1], at[0][2]];
    const one = Object.fromEntries(Object.entries({ ...attributes, _UNSNAPPED: attributes.POSITION }).map(([name, rows]) => [name, [...rows, rows[0]]]));
    return { order, attributes: { ...one, POSITION: [...at, corner] } };
  }) }]) };
});
