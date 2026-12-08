import { Refused } from './world.mjs';

const KINDS = { box: 0, sphere: 1, capsule: 2, cylinder: 3 };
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

export function shapesBytes(solids, source, plant) {
  const listed = identified(solids);
  const out = Buffer.alloc(44 + SHAPE_BYTES * listed.length);
  out.write('SHPS', 0, 'latin1');
  out.writeUInt32LE(1, 4);
  Buffer.from(source).copy(out, 8);
  out.writeUInt32LE(listed.length, 40);
  listed.forEach((s, n) => {
    const at = 44 + SHAPE_BYTES * n;
    const pos = n === 0 && plant === 'copy_box_moved' ? [s.pos[0] + 0.5, s.pos[1], s.pos[2]] : s.pos;
    out.write(s.id, at, 'utf8');
    out.writeUInt32LE(KINDS[s.kind], at + 32);
    [...pos, ...s.q, ...s.sizes].forEach((v, k) => out.writeFloatLE(v, at + 36 + 4 * k));
  });
  return out;
}
