import { readGlb } from './glb.mjs';

const TURN = { '+x': [0, -Math.SQRT1_2, 0, Math.SQRT1_2], '-x': [0, Math.SQRT1_2, 0, Math.SQRT1_2], '-z': [0, 1, 0, 0], '+z': [0, 0, 0, 1] };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function accessorBytes(glb, index) {
  const a = glb.json.accessors?.[index];
  const view = a && glb.json.bufferViews?.[a.bufferView];
  if (!view) return Buffer.alloc(0);
  const buffer = glb.buffers[view.buffer ?? 0] ?? Buffer.alloc(0);
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const row = SIZE[a.componentType] * WIDTH[a.type];
  const step = view.byteStride || row;
  const rows = [];
  for (let i = 0; i < a.count; i++) rows.push(buffer.subarray(start + i * step, start + i * step + row));
  return Buffer.concat(rows);
}

function owners(json) {
  const named = new Map();
  const name = (index, what) => { if (index !== undefined && !named.has(index)) named.set(index, what); };
  (json.meshes ?? []).forEach((m, mi) => (m.primitives ?? []).forEach((p, pi) => {
    for (const [attribute, index] of Object.entries(p.attributes ?? {})) name(index, attribute === 'POSITION' ? `the positions of mesh ${mi} primitive ${pi}` : `the ${attribute} of mesh ${mi} primitive ${pi}`);
    name(p.indices, `the indices of mesh ${mi} primitive ${pi}`);
  }));
  (json.skins ?? []).forEach((s, si) => name(s.inverseBindMatrices, `skin ${si}'s inverse bind matrices`));
  (json.animations ?? []).forEach((a, ai) => (a.channels ?? []).forEach((c, ci) => {
    const sampler = a.samplers?.[c.sampler];
    name(sampler?.input, `animation ${ai} channel ${ci}'s times`);
    name(sampler?.output, `animation ${ai} channel ${ci}'s values`);
  }));
  return named;
}

export function facing(deliveredBytes, meshBytes, forward) {
  const turn = TURN[forward];
  if (!turn) return { found: [`the provider's pinned descriptor names the forward axis ${forward}, which isn't +x, -x, +z or -z`] };
  if (forward === '+z') return Buffer.compare(Buffer.from(deliveredBytes), Buffer.from(meshBytes)) === 0 ? { found: [], readings: { turned: 0 } } : { found: ['the provider delivered a mesh facing +z, and the result differs from what it delivered'] };
  const delivered = readGlb(deliveredBytes);
  const mesh = readGlb(meshBytes);
  const found = [];
  const before = delivered.json.nodes ?? [];
  const after = mesh.json.nodes ?? [];
  const root = after.length - 1;
  const scene = mesh.json.scenes?.[mesh.json.scene ?? 0];
  const oldScene = delivered.json.scenes?.[delivered.json.scene ?? 0];
  const top = after[root];
  const turned = top?.name === 'forward' && after.length === before.length + 1 && same(scene?.nodes, [root]) && same(top.children ?? [], oldScene?.nodes ?? [])
    && top.translation === undefined && top.scale === undefined && top.matrix === undefined && (top.rotation ?? []).length === 4 && top.rotation.every((q, i) => Math.abs(q - turn[i]) < 1e-6);
  if (!turned) found.push(`the result has no new root node named forward that turns ${forward} to +z about +Y, with every root the provider delivered as its child`);
  for (let n = 0; n < before.length; n++) {
    const was = before[n];
    const now = after[n] ?? {};
    for (const field of ['translation', 'rotation', 'scale', 'matrix']) if (!same(was[field], now[field])) { found.push(`node ${n}'s transform differs from what the provider delivered`); break; }
  }
  const named = owners(delivered.json);
  const accessors = delivered.json.accessors ?? [];
  for (let i = 0; i < accessors.length; i++) {
    if (!same(accessors[i], mesh.json.accessors?.[i]) || Buffer.compare(accessorBytes(delivered, i), accessorBytes(mesh, i)) !== 0) found.push(`${named.get(i) ?? `accessor ${i}`} differ${named.has(i) ? '' : 's'} from what the provider delivered`);
  }
  return { found, readings: { turned: turned ? 1 : 0 } };
}
