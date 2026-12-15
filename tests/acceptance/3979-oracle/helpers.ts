import { expect } from 'vitest';
import { DOC, box, sceneDoc, world, type Handles, type JsonObject, type LogicItem, type Vec3 } from '../213/helpers.ts';
import { probeHandles } from '../213/fixtures.ts';
import { bytesOf, everyStep, everyStepWrites, hitCount, resultsIn, runLogic, syncParams } from '../3979/helpers.ts';

export * from '../3979/helpers.ts';

export const STONE: JsonObject = { stone: { friction: 0.5, restitution: 0, density: 1000 } };
export const oneWorldScene = (evidence: string, title: string, id: string, w: JsonObject, logic: Record<string, LogicItem>): JsonObject =>
  sceneDoc(evidence, { title, span: '2s', worlds: { [id]: w }, logic });

interface SyncHit { id: number; point: Vec3; normal: Vec3; distance: number }
function hitsOf(result: Buffer): SyncHit[] {
  return Array.from({ length: Math.min(hitCount(result), 8) }, (_, h) => {
    const at = 8 + 64 * h;
    const v3 = (o: number): Vec3 => [result.readDoubleLE(at + o), result.readDoubleLE(at + o + 8), result.readDoubleLE(at + o + 16)];
    return { id: result.readUInt32LE(at), point: v3(8), normal: v3(32), distance: result.readDoubleLE(at + 56) };
  });
}

const PER_ITEM = 200;
const ASKING_STEP = 1;
export function askInStep(bin: string, evidence: string, make: (logic: Record<string, LogicItem>) => JsonObject, id: string, requestsFor: (w: number) => Buffer[], what: string): { hits: SyncHit[][]; handles: Handles } {
  const handles = probeHandles(bin, evidence, make, what);
  const w = handles.worlds[id];
  expect(w, `${what}: handles name world ${id}`).toBeDefined();
  const requests = requestsFor(w!);
  const chunks = Array.from({ length: Math.ceil(requests.length / PER_ITEM) }, (_, i) => requests.slice(i * PER_ITEM, (i + 1) * PER_ITEM));
  const name = (i: number): string => `asker${String(i).padStart(2, '0')}`;
  const items = Object.fromEntries(chunks.map((c, i) => [name(i), {
    program: everyStep(c, `${id}_${requests.length}_${i}`),
    params: syncParams(c.length, { writes: everyStepWrites(c.length), budget: { fuel: 4_000_000 } }),
  }]));
  const { reply, steps } = runLogic(bin, evidence, DOC(93), make(items), ASKING_STEP + 1, what);
  expect(reply['traps'] ?? [], `${what}: no asker traps`).toEqual([]);
  const hits = chunks.flatMap((c, i) => {
    const results = resultsIn(bytesOf(steps[ASKING_STEP]!, `${name(i)}.seen`, what));
    expect(results.length, `${what}: ${name(i)} holds a result for each of its ${c.length} requests`).toBe(c.length);
    return results.map(hitsOf);
  });
  return { hits, handles };
}

interface Cubes { world: JsonObject; ids: string[]; centres: Vec3[] }
export function cubeLattice(nx: number, ny: number, nz: number): Cubes {
  const ids: string[] = [];
  const centres: Vec3[] = [];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    ids.push(`cube_${x}${y}${z}`);
    centres.push([2 * x + 0.5, 2 * y + 0.5, 2 * z + 0.5]);
  }
  return {
    world: world({
      contact_materials: STONE,
      shapes: { cube: box([0.5, 0.5, 0.5]) },
      bodies: Object.fromEntries(ids.map((id, i) => [id, { kind: 'static', shapes: [{ shape: 'cube', contact_material: 'stone' }], pose: { pos: centres[i]! } }])),
    }),
    ids, centres,
  };
}

export interface Case { name: string; request: (w: number) => Buffer; want: string[] }
export function askCases(bin: string, evidence: string, title: string, id: string, w: JsonObject, cases: Case[], what: string): string[] {
  const make = (logic: Record<string, LogicItem>): JsonObject => oneWorldScene(evidence, title, id, w, logic);
  const { hits, handles } = askInStep(bin, evidence, make, id, (h) => cases.map((c) => c.request(h)), what);
  const names = Object.fromEntries(Object.entries(handles.bodies[id] ?? {}).map(([name, h]) => [h, name]));
  return cases.flatMap((c, i) => {
    const got = hits[i]!.map((h) => names[h.id] ?? `handle ${h.id}`).sort();
    const want = [...c.want].sort();
    return JSON.stringify(got) === JSON.stringify(want) ? [] : [`${c.name}: hits [${got.join(', ')}], want [${want.join(', ')}]`];
  });
}
