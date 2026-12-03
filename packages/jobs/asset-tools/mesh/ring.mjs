import { Refused } from './gltf.mjs';

export const tilesASide = (views) => Math.ceil(Math.sqrt(views));

export function layout({ views, size, below_px: below }) {
  const n = tilesASide(views);
  const tile = Math.floor(size / n);
  const px = below ?? tile;
  if (px > tile) throw new Refused(`below_px ${px} is wider than a tile, ${tile} px at views ${views} and size ${size}`);
  return { n, tile, below: px };
}

export const degrees = (view, views) => (360 * view) / views;

function frame(positions) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let a = 0; a < 3; a++) {
    lo[a] = Math.min(lo[a], positions[i + a]);
    hi[a] = Math.max(hi[a], positions[i + a]);
  }
  const largest = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  if (!(largest > 0)) throw new Refused('the mesh has no extent, so no view of it covers a pixel');
  return { centre: lo.map((v, a) => (v + hi[a]) / 2), largest };
}

export function capture(mesh, view, views, below, tile) {
  const { centre, largest } = frame(mesh.positions);
  const k = below / largest;
  const theta = (2 * Math.PI * view) / views;
  const [rx, rz] = [Math.cos(theta), -Math.sin(theta)];
  const [dx, dz] = [Math.sin(theta), Math.cos(theta)];
  const count = mesh.positions.length / 3;
  const sx = new Float64Array(count);
  const sy = new Float64Array(count);
  const sz = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [mesh.positions[i * 3] - centre[0], mesh.positions[i * 3 + 1] - centre[1], mesh.positions[i * 3 + 2] - centre[2]];
    sx[i] = tile / 2 + (x * rx + z * rz) * k;
    sy[i] = tile / 2 - y * k;
    sz[i] = x * dx + z * dz;
  }
  const depth = new Float64Array(tile * tile).fill(-Infinity);
  const owner = new Int32Array(tile * tile).fill(-1);
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b, c] = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]];
    const [ax, ay, bx, by, cx, cy] = [sx[a], sy[a], sx[b], sy[b], sx[c], sy[c]];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area === 0) continue;
    const s = area > 0 ? 1 : -1;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(tile - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(tile - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const wa = s * ((cx - bx) * (py - by) - (cy - by) * (px - bx));
        const wb = s * ((ax - cx) * (py - cy) - (ay - cy) * (px - cx));
        const wc = s * ((bx - ax) * (py - ay) - (by - ay) * (px - ax));
        if (wa < 0 || wb < 0 || wc < 0) continue;
        const z = (wa * sz[a] + wb * sz[b] + wc * sz[c]) / (wa + wb + wc);
        const at = y * tile + x;
        if (z > depth[at]) { depth[at] = z; owner[at] = t / 3; }
      }
    }
  }
  return owner;
}
