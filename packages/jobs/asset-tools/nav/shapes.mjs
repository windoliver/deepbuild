import { Refused } from './world.mjs';

const KINDS = { box: 0, sphere: 1, capsule: 2, cylinder: 3, mesh: 4, convex: 5 };
const SHAPE_BYTES = 76;

function identified(solids) {
  const count = new Map();
  for (const s of solids) count.set(s.body, (count.get(s.body) ?? 0) + 1);
  const seen = new Map();
  return solids.map((s) => {
    const n = seen.get(s.body) ?? 0;
    seen.set(s.body, n + 1);
    const id = count.get(s.body) === 1 ? s.body : `${s.body}/${n}`;
    if (Buffer.byteLength(id, 'utf8') > 32) throw new Refused(`the static shape ${id}'s ID is over the 32 bytes static.shapes@1 holds`);
    return { ...s, id };
  }).sort((a, b) => Buffer.compare(Buffer.from(a.id, 'utf8'), Buffer.from(b.id, 'utf8')));
}

function tail(s) {
  const out = Buffer.alloc(40);
  if (s.source) Buffer.from(s.source, 'hex').copy(out);
  if (s.kind !== 'triangles') return out;
  const f32s = (vs) => { const b = Buffer.alloc(4 * vs.length); vs.forEach((v, k) => b.writeFloatLE(v, 4 * k)); return b; };
  const u32s = (vs) => { const b = Buffer.alloc(4 * vs.length); vs.forEach((v, k) => b.writeUInt32LE(v, 4 * k)); return b; };
  const vertices = s.of === 'mesh' ? s.local.vertices : s.local.points;
  const triangles = s.of === 'mesh' ? s.local.triangles : [];
  out.writeUInt32LE(vertices.length, 32);
  out.writeUInt32LE(triangles.length, 36);
  return Buffer.concat([out, f32s(vertices.flat()), u32s(triangles.flat())]);
}

export function shapesBytes(solids, source, plant) {
  const listed = identified(solids);
  const version = listed.some((s) => s.kind === 'triangles') ? 2 : 1;
  const parts = [];
  const head = Buffer.alloc(44);
  head.write('SHPS', 0, 'latin1');
  head.writeUInt32LE(version, 4);
  Buffer.from(source).copy(head, 8);
  head.writeUInt32LE(listed.length, 40);
  parts.push(head);
  listed.forEach((s, n) => {
    const out = Buffer.alloc(SHAPE_BYTES);
    const tri = s.kind === 'triangles';
    const place = tri ? s.at : s;
    const pos = n === 0 && plant === 'copy_box_moved' ? [place.pos[0] + 0.5, place.pos[1], place.pos[2]] : place.pos;
    out.write(s.id, 0, 'utf8');
    out.writeUInt32LE(KINDS[tri ? s.of : s.kind], 32);
    [...pos, ...place.q, ...(tri ? [0, 0, 0] : s.sizes)].forEach((v, k) => out.writeFloatLE(v, 36 + 4 * k));
    parts.push(out);
    if (version === 2) parts.push(tail(s));
  });
  return Buffer.concat(parts);
}
