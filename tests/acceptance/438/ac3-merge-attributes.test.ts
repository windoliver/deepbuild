import { describe, it } from 'vitest';
import {
  AC, type GpuPlanted, type Image, PLATES, accessorRows, arr, collectionRow, failsNaming, mergeCall, mergedOf, none, num, obj, oneFrame, readFinal, readGltf, requireMetal, runGpu,
  shown, str, useDir, useGpu, writeJson, writePlates, platesDoc,
} from './helpers.ts';

const ID = AC[3];
const bin = useGpu();
const dir = useDir();
const ATTRIBUTES = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0'] as const;
const CLOSE = 1e-4;
const LEVELS = 2;
const PROXY_LOD = { below_px: 100_000, proxy: 'plates-merge', margin: 0.1 };

type Corner = Record<(typeof ATTRIBUTES)[number], number[]>;
const posKey = (p: number[]): string => p.map((v) => v.toFixed(4)).join(',');
const triKey = (t: Corner[]): string => t.map((c) => posKey(c.POSITION)).sort().join('|');

function ownTriangles(id: string): Corner[][] {
  const m = PLATES[id]!;
  const corner = (i: number): Corner => ({
    POSITION: m.plate.positions[i]!.map((v, c) => v + m.at[c]!), NORMAL: [...m.plate.normals[i]!], TEXCOORD_0: [...m.plate.uvs[i]!], COLOR_0: [...m.plate.colors[i]!],
  });
  const out: Corner[][] = [];
  for (let k = 0; k < m.plate.indices.length; k += 3) out.push([0, 1, 2].map((j) => corner(m.plate.indices[k + j]!)));
  return out;
}

function proxyTriangles(path: string): { members: Map<string, Corner[][]>; problems: string[] } {
  const g = readGltf(path);
  const problems: string[] = [];
  const prims = arr(obj(arr(g.json['meshes'], 'the proxy\'s meshes')[0], 'meshes[0]')['primitives'], 'meshes[0].primitives');
  const prim = obj(prims[0], 'the proxy\'s primitive');
  const attrs = obj(prim['attributes'], 'the proxy\'s attributes');
  const rows: Partial<Record<(typeof ATTRIBUTES)[number], number[][]>> = {};
  for (const a of ATTRIBUTES) {
    if (typeof attrs[a] !== 'number') problems.push(`the merge proxy has no ${a}, which its members draw with`);
    else rows[a] = accessorRows(g, attrs[a]);
  }
  const indices = accessorRows(g, num(prim['indices'], 'the proxy\'s indices')).map((r) => r[0]!);
  const members = new Map<string, Corner[][]>();
  for (const [j, m] of arr(obj(prim['extras'], 'the proxy primitive\'s extras')['members'], 'extras.members').entries()) {
    const o = obj(m, `extras.members[${j}]`);
    const first = num(o['first'], 'first'); const count = num(o['count'], 'count');
    const tris: Corner[][] = [];
    for (let k = first; k < first + count; k += 3) {
      tris.push([0, 1, 2].map((c) => {
        const v = indices[k + c]!;
        return Object.fromEntries(ATTRIBUTES.map((a) => [a, rows[a]?.[v] ?? []])) as Corner;
      }));
    }
    members.set(str(o['item'], `extras.members[${j}].item`), tris);
  }
  return { members, problems };
}

function attributeProblems(path: string): string[] {
  const { members, problems } = proxyTriangles(path);
  for (const id of Object.keys(PLATES)) {
    const got = members.get(id);
    if (!got) { problems.push(`member ${id} has no range in the merge proxy: ${shown([...members.keys()])}`); continue; }
    const own = ownTriangles(id);
    if (got.length !== own.length) problems.push(`member ${id}: the proxy holds ${got.length} triangles, not its own ${own.length}`);
    const byPos = new Map(got.map((t) => [triKey(t), t]));
    const worst = new Map<string, string>();
    for (const t of own) {
      const p = byPos.get(triKey(t));
      if (!p) { worst.set('POSITION', `member ${id}: POSITION of its triangle at ${t.map((c) => posKey(c.POSITION)).join(' ')} is not in the proxy`); continue; }
      for (const c of t) {
        const q = p.find((x) => posKey(x.POSITION) === posKey(c.POSITION))!;
        for (const a of ATTRIBUTES) {
          if (worst.has(a) || c[a].length === 0) continue;
          if (q[a].length < c[a].length || c[a].some((v, i) => Math.abs(v - q[a][i]!) > CLOSE)) worst.set(a, `member ${id}: ${a} at ${posKey(c.POSITION)} decodes to ${shown(q[a])} in the proxy, not its own ${shown(c[a])}`);
        }
      }
    }
    problems.push(...worst.values());
  }
  return problems;
}

function pixelProblems(members: Image, proxy: Image): string[] {
  let worst = 0; let at = [0, 0]; let differ = 0;
  for (let y = 0; y < members.height; y++) for (let x = 0; x < members.width; x++) for (let c = 0; c < 3; c++) {
    const o = (y * members.width + x) * 4 + c;
    const d = Math.abs(members.rgba[o]! - proxy.rgba[o]!);
    if (d > LEVELS) differ++;
    if (d > worst) { worst = d; at = [x, y]; }
  }
  return differ === 0 ? [] : [`the proxy draws ${differ} channel values more than ${LEVELS} levels off the members, up to ${worst} at (${at[0]}, ${at[1]})`];
}

function mergeProblems(planted?: GpuPlanted): string[] {
  const out = dir();
  const plates = writePlates(out);
  const assets = Object.fromEntries(Object.values(plates).map((p) => [p.sha, p.path]));
  const proxyDoc = writeJson(out, 'plates-proxy', platesDoc(plates, PROXY_LOD));
  const [r] = runGpu(bin(), out, [mergeCall(proxyDoc, 'plates', 'plates-merge')], planted);
  const m = mergedOf(r!, out, 'the merge job on the plates');
  const problems = attributeProblems(m.path);
  const membersFrame = oneFrame(bin(), out, { doc: writeJson(out, 'plates-members', platesDoc(plates, null)), assets }, planted);
  const proxyFrame = oneFrame(bin(), out, { doc: proxyDoc, assets: { ...assets, 'plates-merge': m.path } }, planted);
  const row = collectionRow(proxyFrame, 'plates', problems);
  if (row && row.bands.join('+') !== 'proxy') problems.push(`below its band the plates collection shows ${row.bands.join('+')}, not its proxy: ${shown(row.raw)}`);
  problems.push(...pixelProblems(readFinal(out, membersFrame, 'the members'), readFinal(out, proxyFrame, 'the proxy')));
  return problems;
}

describe(`${ID} a merge proxy keeps every attribute its members draw with`, () => {
  it(`${ID} members a and b (equal positions and indices, other UVs) and c and d (other vertex colors) give a merge proxy whose decoded attributes are each member's own, drawing as the members do`, () => {
    requireMetal();
    none(mergeProblems(), 'the merge proxy of the plates');
  }, 1_800_000);

  it(`${ID} the planted twin merge_shares_by_positions gives b the first one's UVs and fails, naming TEXCOORD_0 and member b`, () => {
    requireMetal();
    failsNaming(mergeProblems('merge_shares_by_positions'), ['member b: TEXCOORD_0'], '--planted merge_shares_by_positions');
  }, 1_800_000);
});
