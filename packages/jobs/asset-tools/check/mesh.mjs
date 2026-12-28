import { readGlb, triangles } from '../mesh/gltf.mjs';
import { PROFILE, REQUIRED } from '../mesh/humanoid.mjs';
import { decodeRgba } from '../mesh/png.mjs';
import { capture, degrees, layout } from '../mesh/ring.mjs';

const TOLERANCE = 0.02;

function apart(want, got, tile) {
  let off = 0;
  for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
    const v = want[y * tile + x];
    let seen = false;
    for (let j = Math.max(0, y - 1); j <= Math.min(tile - 1, y + 1) && !seen; j++) for (let i = Math.max(0, x - 1); i <= Math.min(tile - 1, x + 1); i++) if (got[j * tile + i] === v) { seen = true; break; }
    if (!seen) off++;
  }
  return off;
}

export function coverage(params, mesh, atlasBytes) {
  const { n, tile, below } = layout(params);
  let atlas;
  try { atlas = decodeRgba(atlasBytes); } catch (e) { return [`the atlas can't be read: ${e.message}`]; }
  if (atlas.width !== params.size || atlas.height !== params.size) return [`the atlas is ${atlas.width} × ${atlas.height}, not size ${params.size} × ${params.size}`];
  const shape = triangles(readGlb(mesh));
  const wrong = [];
  for (let view = 0; view < params.views; view++) {
    const want = Uint8Array.from(capture(shape, view, params.views, below, tile), (t) => (t >= 0 ? 1 : 0));
    const got = new Uint8Array(tile * tile);
    const [ox, oy] = [(view % n) * tile, Math.floor(view / n) * tile];
    for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) got[y * tile + x] = atlas.data[((oy + y) * params.size + ox + x) * 4 + 3] >= 128 ? 1 : 0;
    const area = want.reduce((s, v) => s + v, 0);
    const share = (apart(want, got, tile) + apart(got, want, tile)) / Math.max(area, 1);
    if (share > TOLERANCE) wrong.push(`view ${view} (${degrees(view, params.views)}°) misses the mesh's coverage at below_px ${below} by ${(share * 100).toFixed(1)}% of its ${area} pixels`);
  }
  return wrong;
}

export function hulls(params, shapesBytes) {
  let shapes;
  try { ({ shapes } = JSON.parse(Buffer.from(shapesBytes).toString('utf8'))); } catch { return ['the shapes output isn\'t JSON']; }
  if (!Array.isArray(shapes) || !shapes.length) return ['the shapes output holds no hull'];
  if (shapes.length > params.max_hulls) return [`it holds ${shapes.length} hulls, past max_hulls ${params.max_hulls}`];
  return shapes.flatMap((s, i) => {
    const points = Array.isArray(s?.points) ? s.points : [];
    if (s?.kind !== 'convex' || points.length < 4 || points.length > params.max_points) return [`hull ${i} has ${points.length} points, outside 4 to max_points ${params.max_points}`];
    return points.every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) ? [] : [`hull ${i} has a point that is no finite [x, y, z]`];
  });
}

export function bones(params, mesh, mapBytes, plant) {
  let map;
  try { map = JSON.parse(Buffer.from(mapBytes).toString('utf8')); } catch { return ['the bone map isn\'t JSON']; }
  const nodes = readGlb(mesh).json.nodes ?? [];
  const found = [];
  for (const [bone, at] of Object.entries(map?.bones ?? {})) if (!nodes[at?.node]) found.push(`the bone ${bone} names the node ${at?.node}, which the mesh doesn't hold`);
  const profiled = plant === 'bone-map-require-only' ? [] : REQUIRED;
  for (const bone of new Set([...profiled, ...(params.require ?? [])])) if (map?.bones?.[bone] === undefined) found.push(`the bone map lacks the required bone ${bone} of the profile ${PROFILE.name}`);
  return found;
}
