import { describe, expect, it } from 'vitest';
import { ASSEMBLY, readGlb, toY, type GlbNode, type Vec3 } from './cad.ts';
import { AC, TIMEOUT, failedNaming, hubOf, installStub, ok, outputsOf, proof, receiptOf, runJob, statusOf, stored } from './helpers.ts';

const PLACED = 1e-9;
const BOLTS = ['bolt_1', 'bolt_2', 'bolt_3', 'bolt_4'];

function worldOf(nodes: GlbNode[], roots: number[]): Map<number, Vec3> {
  const at = new Map<number, Vec3>();
  const walk = (i: number, parent: Vec3): void => {
    const n = nodes[i]!;
    const t = n.translation ?? (n.matrix ? [n.matrix[12]!, n.matrix[13]!, n.matrix[14]!] : [0, 0, 0]);
    const here: Vec3 = [parent[0] + t[0], parent[1] + t[1], parent[2] + t[2]];
    at.set(i, here);
    for (const c of n.children ?? []) walk(c, here);
  };
  for (const r of roots) walk(r, [0, 0, 0]);
  return at;
}

function keptFailures(bytes: Buffer): string[] {
  const { nodes, roots } = readGlb(bytes);
  const world = worldOf(nodes, roots);
  const parts = nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.mesh !== undefined);
  const failures: string[] = [];
  if (parts.length !== 5) failures.push(`${parts.length} part nodes, not 5: ${parts.map(({ n }) => n.name).join(', ')}`);
  for (const o of ASSEMBLY.occurrences!) {
    const found = parts.find(({ n }) => n.name === o.name);
    if (!found) { failures.push(`no node ${o.name}`); continue; }
    const want = toY(o.at);
    const got = world.get(found.i)!;
    const off = Math.max(...[0, 1, 2].map((k) => Math.abs(got[k]! - want[k]!)));
    if (off > PLACED) failures.push(`${o.name} is placed at ${got.join(', ')}, ${off} m off the file's ${want.join(', ')}`);
  }
  const boltMeshes = new Set(parts.filter(({ n }) => BOLTS.includes(n.name)).map(({ n }) => n.mesh));
  if (boltMeshes.size !== 1) failures.push(`the four bolts use ${boltMeshes.size} meshes, not one shared mesh`);
  return failures;
}

function flatFailures(bytes: Buffer): string[] {
  const { nodes, meshes } = readGlb(bytes);
  const drawn = nodes.filter((n) => n.mesh !== undefined);
  if (drawn.length !== 1) return [`${drawn.length} nodes draw, not one`];
  const names = meshes[drawn[0]!.mesh!]!.primitives.map((p) => p.name).sort();
  const want = ASSEMBLY.occurrences!.map((o) => o.name).sort();
  return JSON.stringify(names) === JSON.stringify(want) ? [] : [`the one node's parts are ${names.join(', ')}, not ${want.join(', ')}`];
}

describe(`${AC[9]} A STEP assembly of a bracket and four identical bolts tessellates with the default assembly: keep into five part nodes at the file's placements within 1e-9 m, the four bolts sharing one mesh, and with flatten into one node with five named parts`, () => {
  it(`${AC[9]} the bracket and four bolts with no assembly param give five part nodes at the file's placements within 1e-9 m, the bolts sharing one mesh`, async () => {
    const w = await hubOf('main');
    await installStub(w, { tool: 'assembly@1.0.0', models: [ASSEMBLY] });
    const r = await runJob(w, 'assembly@1.0.0', ASSEMBLY);
    proof('ac9-keep.json', r.outcome.value);
    expect(statusOf(r.outcome), r.outcome.text.slice(0, 1200)).toBe('done');
    const mesh = stored(w, outputsOf(r.outcome).mesh ?? '');
    expect(mesh, 'the mesh is in the evidence store').not.toBeNull();
    expect(keptFailures(mesh!)).toEqual([]);
  }, TIMEOUT);

  it(`${AC[9]} the same file with assembly: flatten is its own job, a miss, and gives one node with five named parts`, async () => {
    const w = await hubOf('main');
    await installStub(w, { tool: 'assembly-flat@1.0.0', models: [ASSEMBLY] });
    const kept = await runJob(w, 'assembly-flat@1.0.0', ASSEMBLY);
    const r = await runJob(w, 'assembly-flat@1.0.0', ASSEMBLY, { from: 'step', assembly: 'flatten' });
    proof('ac9-flatten.json', { kept: kept.outcome.value, flatten: r.outcome.value });
    expect(statusOf(r.outcome), r.outcome.text.slice(0, 1200)).toBe('done');
    expect(receiptOf(r.outcome).key, 'flatten and keep are two keys').not.toBe(receiptOf(kept.outcome).key);
    const mesh = stored(w, outputsOf(r.outcome).mesh ?? '');
    expect(mesh, 'the mesh is in the evidence store').not.toBeNull();
    expect(flatFailures(mesh!)).toEqual([]);
  }, TIMEOUT);

  it(`${AC[9]} the planted bolt-moved@1.0.0, which places bolt_3 1 mm off the file's placement, fails the job naming a vertex or bolt_3`, async () => {
    const w = await hubOf('main');
    await installStub(w, { tool: 'bolt-moved@1.0.0', models: [ASSEMBLY], twist: { moveOccurrence: ['bolt_3', [1, 0, 0]] } });
    const r = await runJob(w, 'bolt-moved@1.0.0', ASSEMBLY);
    proof('ac9-planted.json', r.outcome.value);
    ok(failedNaming(r, [/\bbolt_3\b|vertex/i], 'the assembly with bolt_3 1 mm off', /tessellate\.frame/), 'the job fails tessellate.frame');
  }, TIMEOUT);
});
