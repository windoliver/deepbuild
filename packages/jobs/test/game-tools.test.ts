import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

type V = number[];
type Files = Record<string, Buffer>;
interface Primitive { material?: number; attributes: Record<string, V[]>; order: number[] }
interface Node { name: string; translation?: V; children?: Node[]; primitives?: Primitive[] }
interface Glb { json: { nodes: { name: string; mesh?: number; children?: number[] }[]; scenes: { nodes: number[] }[]; materials?: object[]; extensionsUsed?: string[]; extensionsRequired?: string[] }; bin: Buffer }
interface Planned { sha256?: string; job?: { kind: string; tool: string; params: string; inputs: (Planned & { name: string })[] }; output?: string }
interface Schema { properties?: Record<string, { default?: unknown }> }
interface Made { params: object; mesh: Buffer; inputs: Files; outputs: Files; chain: { input: string; kind: string; tool: string; key: string }[] }

const JOBS = join(import.meta.dirname, '..');
const TRIANGLES = [5000, 2500, 900, 320];
const within = (triangles: number[]): object => ({ class: 'vehicle', wheels: 4, prompt: 'a car', height: 1.05, budget: 'vehicle', override: { triangles } });
const CLEARCOAT = 'KHR_materials_clearcoat';
const tools = new Map<string, { file: string; params: Schema }>();
const needed = new Map<string, string[]>();
const { primitivesOf, readGlb, writeGlb } = await import(join(JOBS, 'game', 'vehicle', 'glb.mjs')) as { primitivesOf: (glb: Glb, mesh: number) => Primitive[]; readGlb: (bytes: Buffer) => Glb; writeGlb: (roots: Node[], source?: Glb) => Buffer };
const { judge } = await import(join(JOBS, 'game', 'check', 'game.mjs')) as { judge: (spec: object) => { found: string[]; readings: Record<string, number> } };
const { held: shadingHeld } = await import(join(JOBS, 'engine', 'check', 'shading.mjs')) as { held: (kind: string, inputs: [string, Buffer][], outputs: [string, Buffer, boolean][]) => { found: string[] } };
for (const pack of ['game', 'engine', 'unwrap']) {
  const { default: register } = await import(join(JOBS, pack, 'index.ts')) as { default: (deep: unknown) => Promise<void> };
  const registerJobTool = (kind: string, { tool, params, run }: { tool: string; params: Schema; run: { dir: string; entry: string } }): void => { tools.set(`${kind} ${tool}`, { file: join(JOBS, pack, run.dir, run.entry), params }); };
  const registerJob = (kind: string, { schema }: { schema: { inputs: Record<string, { many?: boolean }> } }): void => { needed.set(kind, Object.entries(schema.inputs).flatMap(([name, { many }]) => (many ? [] : [name]))); };
  const deep = { registerJobTool, registerJob };
  await register(new Proxy({}, { get: (_, name) => deep[name as keyof typeof deep] ?? (() => undefined) }));
}
const digest = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
const base64 = (files: Files): Record<string, string> => Object.fromEntries(Object.entries(files).map(([name, b]) => [name, b.toString('base64')]));

function answered(kind: string, tool: string, params: object, inputs: Files): { outputs?: Record<string, string>; refused?: string } {
  const { file, params: schema } = tools.get(`${kind} ${tool}`)!;
  const defaults = Object.fromEntries(Object.entries(schema.properties ?? {}).flatMap(([name, p]) => (p.default === undefined ? [] : [[name, p.default]])));
  const given = { ...base64(inputs), ...(kind === 'asset.game' && { mesh: [inputs['mesh']!.toString('base64')] }) };
  const made = spawnSync(process.execPath, [file], { input: JSON.stringify({ params: { ...defaults, ...params }, inputs: given }), encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(made.status, made.stderr).toBe(0);
  return JSON.parse(made.stdout) as ReturnType<typeof answered>;
}

function ran(...job: Parameters<typeof answered>): Files {
  const { outputs, refused } = answered(...job);
  expect(refused).toBeUndefined();
  return Object.fromEntries(Object.entries(outputs!).map(([name, b]) => [name, Buffer.from(b, 'base64')]));
}

function made(mesh: Buffer, params: object, tool = 'asset-vehicle@1.0.0'): Made {
  const ask = { given: { mesh: { sha256: digest(mesh) } } };
  const plan = JSON.parse(ran('asset.game', tool, params, { mesh, '#plan': Buffer.from(JSON.stringify(ask)) })['plan']!.toString()) as (Planned & { name: string })[];
  const held = new Map<string, Files>();
  const chain: Made['chain'] = [];
  const planned = ({ job, output }: Planned, input: string): Buffer => {
    if (!job) return mesh;
    expect(job.inputs.map((i) => i.name), `the inputs of ${job.kind}`).toEqual(expect.arrayContaining(needed.get(job.kind)!));
    const key = JSON.stringify(job);
    if (!held.has(key)) held.set(key, ran(job.kind, job.tool, JSON.parse(job.params) as object, Object.fromEntries(job.inputs.map((i) => [i.name, planned(i, `${input}/${i.name}`)]))));
    chain.push({ input, kind: job.kind, tool: job.tool, key: digest(key) });
    return held.get(key)![output!]!;
  };
  const inputs = { mesh, ...Object.fromEntries(plan.map((input) => [input.name, planned(input, input.name)])) };
  return { params, mesh, inputs, chain, outputs: ran('asset.game', tool, params, inputs) };
}
const judged = ({ params, inputs, outputs, chain }: Made): ReturnType<typeof judge> => judge({ job: { params, inputs: base64(inputs), chain }, outputs: base64(outputs) });

const quads = (rows: V[][]): V[][] => rows.slice(1).flatMap((row, i) => row.slice(1).flatMap((q, j) => { const [a, b, d] = [rows[i]![j]!, rows[i]![j + 1]!, row[j]!]; return [[a, b, q], [a, q, d]]; }));
const steps = (n: number): number[] => Array.from({ length: n + 1 }, (_, k) => k);
const boxed = ([x, y, z]: V, [w, h, d]: V, n = 1): V[][] => [0, 1, 2].flatMap((axis) => [-1, 1].flatMap((side) => quads(steps(n).map((i) => steps(n).map((j) => {
  const at = [side, side * ((2 * i) / n - 1), (2 * j) / n - 1];
  return [x! + (w! * at[(3 - axis) % 3]!) / 2, y! + (h! * at[(4 - axis) % 3]!) / 2, z! + (d! * at[(5 - axis) % 3]!) / 2];
})))));
const turned = (profile: V[], [y, z] = [0, 0]): V[][] => quads(profile.map(([x, r]) => steps(32).map((k) => { const a = (2 * Math.PI * (k % 32)) / 32; return [x!, y! + r! * Math.cos(a), z! + r! * Math.sin(a)]; }))).filter((face) => new Set(face.map(String)).size === 3);
function primitive(material: number, faces: V[][]): Primitive {
  const at = new Map<string, number>();
  const points: V[] = [];
  const order = faces.flat().map((p) => {
    const key = String(p.map((x) => Math.fround(x) + 0));
    if (!at.has(key)) at.set(key, points.push(p) - 1);
    return at.get(key)!;
  });
  return { material, attributes: { POSITION: points }, order };
}

const R = 0.35;
const wheel = (): Primitive[] => [
  primitive(1, turned([[-0.1, 0.22], [-0.1, R], [0.1, R], [0.1, 0.22]])),
  primitive(2, [...turned([[0.1, 0.22], [0.08, 0.06]]), ...turned([[-0.08, 0.06], [-0.1, 0.22]])]),
  primitive(3, [...turned([[0.08, 0.06], [0.09, 0]]), ...turned([[-0.09, 0], [-0.08, 0.06]])]),
];
const spoked = (): Primitive[] => {
  const split = (faces: V[][], apart: (band: number, sector: number) => boolean): V[][][] => [true, false].map((is) => faces.filter((_, i) => apart(i >> 6, (i >> 1) % 32) === is));
  const [marks, tyre] = split(turned([[-0.1, 0.22], [-0.1, 0.305], [-0.1, 0.325], [-0.1, R], [0.1, R], [0.1, 0.325], [0.1, 0.305], [0.1, 0.22]]), (band, sector) => band % 4 === 1 || (sector + 1) % 32 < 3);
  const [spokes, rim] = split([...turned([[0.1, 0.22], [0.08, 0.12]]), ...turned([[-0.08, 0.12], [-0.1, 0.22]])], (_, sector) => (sector + 1) % 8 < 3);
  return [primitive(4, marks!), primitive(1, tyre!), primitive(0, spokes!), primitive(2, rim!), primitive(3, [...turned([[0.08, 0.12], [0.09, 0]]), ...turned([[-0.09, 0], [-0.08, 0.12]])])];
};
const painted = (): Primitive[] => {
  const p = primitive(1, wheel().flatMap(facesOf));
  return [{ ...p, attributes: { ...p.attributes, TEXCOORD_0: p.attributes['POSITION']!.map(([, y, z]) => [y!, z!]) } }];
};
const coated = { json: { materials: Array.from({ length: 5 }, (_, i) => (i ? {} : { extensions: { [CLEARCOAT]: { clearcoatFactor: 1 } } })), extensionsUsed: [CLEARCOAT] } as unknown as Glb['json'], bin: Buffer.alloc(0) };
interface Json { nodes: (Omit<Node, 'children'> & { scale?: V; mesh?: number; children?: number[] })[]; scenes: { nodes: number[] }[]; meshes: { primitives: { mode?: number; attributes?: object }[] }[]; accessors: { bufferView?: number; count?: number; sparse?: object }[]; materials: object[]; images?: object[]; extensionsRequired: string[] }
interface Vehicle { shapes: Record<string, { half_height: number }>; body: { shapes: { shape: string; offset?: { pos?: V; rot?: V } }[] } }
function changed(bytes: Buffer, change: (json: Json) => void): Buffer {
  const { json, bin } = readGlb(bytes);
  const own = Object.assign(json as unknown as Json, { extensionsRequired: [] });
  change(own);
  const text = Buffer.from(JSON.stringify(own).padEnd(4 * Math.ceil(JSON.stringify(own).length / 4)));
  const words = (...of: number[]): Buffer => Buffer.from(Uint32Array.from(of).buffer);
  return Buffer.concat([words(0x46546c67, 2, 28 + text.length + bin.length, text.length, 0x4e4f534a), text, words(bin.length, 0x004e4942), bin]);
}
const facesOf = ({ attributes: { POSITION: at }, order }: Primitive): V[][] => Array.from({ length: order.length / 3 }, (_, i) => [0, 1, 2].map((k) => at![order[3 * i + k]!]!));
const facing = ([a, b, c]: V[]): V => {
  const [u, v] = [b!, c!].map((p) => p.map((x, k) => x - a![k]!)) as [V, V];
  const n = [0, 1, 2].map((k) => u[(k + 1) % 3]! * v[(k + 2) % 3]! - u[(k + 2) % 3]! * v[(k + 1) % 3]!);
  return n.map((x) => x / Math.hypot(...n));
};
const apart = (p: Primitive): Primitive => ({ ...p, attributes: { POSITION: facesOf(p).flat() }, order: p.order.map((_, i) => i) });
const withFlats = ({ attributes: { POSITION: at }, order, ...rest }: Primitive): Primitive => {
  const [a, b] = order as [number, number];
  return { ...rest, attributes: { POSITION: [...at!, at![a]!.map((x, k) => (x + at![b]![k]!) / 2)] }, order: [...order, a, b, b, a, a, b, a, at!.length, b] };
};
const flatShaded = (p: Primitive): Primitive => ({ ...apart(p), attributes: { POSITION: facesOf(p).flat(), NORMAL: facesOf(p).flatMap((face) => face.map(() => facing(face))) } });
const trianglesIn = (primitives: Primitive[]): number => primitives.reduce((n, p) => n + p.order.length / 3, 0);
const car = (drawn = 4, stored = (p: Primitive): Primitive => p, wheels = wheel): Buffer => writeGlb([{ name: 'car', children: [
  { name: 'body', primitives: [primitive(0, boxed([0, 0.6, 0], [1.4, 0.4, 3.6], 20))] },
  { name: 'glass', primitives: [primitive(4, boxed([0, 0.925, -0.2], [1.2, 0.25, 1.4]))] },
  { name: 'light_front', primitives: [primitive(4, boxed([0, 0.6, 1.85], [1, 0.1, 0.1]))] },
  { name: 'interior', primitives: [primitive(0, turned([[-0.5, 0], [-0.4, 0.06], [0, 0.1], [0.4, 0.06], [0.5, 0]], [0.92, -0.2]))] },
  ...[[0.8, 1.2], [-0.8, 1.2], [0.8, -1.2], [-0.8, -1.2]].map(([x, z], i) => ({ name: `wheel_${i}`, translation: [x!, R, z!], ...(i < drawn && { primitives: wheels() }) })),
].map((part) => ({ ...part, ...(part.primitives && { primitives: part.primitives.map(stored) }) })) }], coated);

describe('asset.game makes a car over its triangle budget into a set that keeps to it', () => {
  let set: Made;
  let lods: { triangles: number; error: number }[];
  let asset: Glb;
  beforeAll(() => {
    set = made(car(), within(TRIANGLES));
    ({ lods } = JSON.parse(set.outputs['set']!.toString()) as { lods: typeof lods });
    asset = readGlb(set.outputs['asset']!);
  }, 600_000);

  const wheelsAt = (level: number, from = asset): Primitive[][] => {
    const { nodes, scenes } = from.json;
    return nodes[scenes[0]!.nodes[level]!]!.children!.map((n) => nodes[n]!).filter((n) => n.name.startsWith('wheel_')).map((n) => primitivesOf(from, n.mesh!));
  };
  const rimsOf = (wheels: Primitive[][]): number[] => wheels.map((wheel) => Math.round(1000 * Math.max(...wheel.filter((p) => p.material !== 1).flatMap((p) => p.attributes['POSITION']!.map(([, y, z]) => Math.hypot(y!, z!))))));

  it('leaves every wheel at LOD 0 as it was drawn and takes the cut from the rest', () => {
    expect(wheelsAt(0).map(trianglesIn)).toEqual([0, 0, 0, 0].map(() => trianglesIn(wheel())));
  });

  it('draws a wheel at LOD 3 as a disc whose rim is as large as the drawn one', () => {
    expect(rimsOf(wheelsAt(3))).toEqual([220, 220, 220, 220]);
  });

  it('gives a wheel at LOD 3 what most of its tyre and rim show, not the stripe and the spoke at its top, the line round its wall or the cap at its middle', () => {
    const wheels = wheelsAt(3, readGlb(made(car(4, (p) => p, spoked), within(TRIANGLES)).outputs['asset']!));
    expect(wheels.map((wheel) => wheel.map((p) => p.material))).toEqual([0, 0, 0, 0].map(() => [1, 1, 2, 1, 2]));
    expect(rimsOf(wheels)).toEqual([220, 220, 220, 220]);
  });

  it('paints each face of a wheel at LOD 3 with what the drawn wheel shows there, where tyre and rim share one texture', () => {
    const wheels = wheelsAt(3, readGlb(made(car(4, (p) => p, painted), within(TRIANGLES)).outputs['asset']!));
    const off = wheels.flat().flatMap(({ attributes: { POSITION: at, TEXCOORD_0: uv }, order }) => Array.from({ length: order.length / 3 }, (_, i) => {
      const face = [0, 1, 2].map((k) => order[3 * i + k]!);
      const middle = (rows: V[], axis: number): number => face.reduce((sum, v) => sum + rows[v]![axis]! / 3, 0);
      return Math.hypot(middle(uv!, 0) - middle(at!, 1), middle(uv!, 1) - middle(at!, 2));
    }));
    expect(off.length).toBe(4 * 68);
    expect(Math.max(...off)).toBeLessThan(R / 2);
  });

  it('shades the tread of a wheel at LOD 3 round, though each of its faces shows its own point of the texture', () => {
    const wheels = wheelsAt(3, readGlb(made(car(4, (p) => p, painted), within(TRIANGLES)).outputs['asset']!));
    const off = wheels.flatMap(([tread]) => tread!.attributes['NORMAL']?.map((n, v) => Math.hypot(...n.map((x, k) => x - [0, 1 / R, 1 / R][k]! * tread!.attributes['POSITION']![v]![k]!))) ?? [1]);
    expect(Math.max(...off)).toBeLessThan(1e-6);
  });

  it('keeps every level within its budget, wheels that can\'t be cut further included', () => {
    expect(lods.map(({ triangles }, i) => triangles <= TRIANGLES[i]!), lods.map((l) => l.triangles).join(', ')).toEqual([true, true, true, true]);
  });

  it('counts a part that a level leaves out in that level\'s error', () => {
    const errors = lods.map((l) => l.error);
    expect(errors.slice(1).map((e, i) => e > errors[i]! + 1e-6), errors.join(', ')).toEqual([true, true, true]);
  });

  it('declares the extensions its materials use', () => {
    expect(asset.json.extensionsUsed).toEqual([CLEARCOAT]);
  });

  it('passes its own check, which reads the errors the set gives', () => {
    const { found, readings } = judged(set);
    expect(found).toEqual([]);
    expect(lods.map(({ error }, i) => Math.abs(readings[`lod${i}_error`]! - error) < 1e-6), lods.map((l, i) => `${readings[`lod${i}_error`]} for ${l.error}`).join(', ')).toEqual([true, true, true, true]);
  });

  it('makes the same set of a car whose faces share no corner', () => {
    const { outputs } = made(car(4, apart), within(TRIANGLES));
    expect(outputs['set']!.toString()).toBe(set.outputs['set']!.toString());
    expect(digest(outputs['asset']!)).toBe(digest(set.outputs['asset']!));
  });

  it('cuts a flat-shaded car as far, and shades every level flat', () => {
    const flat = made(car(4, flatShaded), within(TRIANGLES)).outputs;
    expect(flat['set']!.toString()).toBe(set.outputs['set']!.toString());
    const glb = readGlb(flat['asset']!);
    const shaded = glb.json.nodes.flatMap(({ mesh }) => (mesh === undefined ? [] : primitivesOf(glb, mesh))).filter((p) => p.attributes['NORMAL']);
    const off = shaded.flatMap((p) => facesOf(p).flatMap((face, i) => [0, 1, 2].map((k) => Math.hypot(...p.attributes['NORMAL']![p.order[3 * i + k]!]!.map((x, c) => x - facing(face)[c]!)))));
    expect(shaded.length).toBeGreaterThan(20);
    expect(Math.max(...off)).toBeLessThan(0.001);
  });

  it('passes a car with faces of no area in every part, and gives each level an error', () => {
    const rough = made(car(4, withFlats), within(TRIANGLES));
    expect(judged(rough).found).toEqual([]);
    expect((JSON.parse(rough.outputs['set']!.toString()) as { lods: typeof lods }).lods.map(({ error }) => typeof error)).toEqual(['number', 'number', 'number', 'number']);
  });

  it('passes a toy car on a toy\'s suspension, which weighs less than half a kilogram', () => {
    const toy = made(changed(car(), ({ nodes }) => { nodes.find((n) => n.name === 'car')!.scale = [0.1, 0.1, 0.1]; }), { ...within(TRIANGLES), height: 0.105, override: { triangles: TRIANGLES, texture: 512, suspension: { rest: 0.03, travel: 0.02, hz: 6, damping_ratio: 0.3 } } });
    expect(judged(toy).found).toEqual([]);
  });

  it('refuses a set that collides, turns or draws elsewhere than its LOD 0', () => {
    const found = (outputs: Files): string[] => judged({ ...set, outputs: { ...set.outputs, ...outputs } }).found.map((f) => f.split(':')[0]!);
    const physics = (change: (vehicle: Vehicle) => void): Files => {
      const own = JSON.parse(set.outputs['set']!.toString()) as { vehicle: Vehicle };
      change(own.vehicle);
      return { set: Buffer.from(JSON.stringify(own)) };
    };
    const drawn = (change: (json: Json) => void): Files => ({ asset: changed(set.outputs['asset']!, change) });
    const levelsOf = ({ nodes, scenes }: Json): Json['nodes'] => scenes[0]!.nodes.map((n) => nodes[n]!);
    const cases: [string, Files, string[]][] = [
      ['a body that collides with nothing', physics(({ body }) => { body.shapes.shift(); }), ['physics.agree']],
      ['a body that collides 0.2 m under where it is drawn', physics(({ body }) => { body.shapes[0]!.offset = { pos: [0, -0.2, 0] }; }), ['physics.agree']],
      ['a cylinder 1 m beside its wheel', physics(({ body }) => { body.shapes[1]!.offset!.pos![0]! += 1; }), ['wheel.physics']],
      ['a cylinder that stands on end', physics(({ body }) => { body.shapes[1]!.offset!.rot = [0, 0, 0]; }), ['wheel.physics']],
      ['a cylinder twice as wide as its wheel', physics(({ shapes }) => { shapes['wheel_0']!.half_height *= 2; }), ['wheel.physics']],
      ['a set without the interior', drawn((json) => { for (const level of levelsOf(json)) level.children = level.children!.filter((n) => !json.nodes[n]!.name.startsWith('interior')); }), ['lod.parts', 'lod.parts']],
      ['a LOD 3 drawn 5 m to the side', drawn((json) => { levelsOf(json)[3]!.translation = [5, 0, 0]; }), ['lod.parts', ...[0, 1, 2, 3].map(() => 'wheel.pivot')]],
      ['a LOD 1 wheel that turns about a point beside its hub', drawn((json) => { json.nodes.find((n) => n.name === 'wheel_0_LOD1')!.translation![1]! += 0.01; }), ['wheel.pivot']],
    ];
    expect(cases.map(([what, outputs]) => [what, found(outputs)])).toEqual(cases.map(([what, , codes]) => [what, codes]));
  });

  it('tells a vehicle with too many materials to draw it with fewer, since its recipe takes no bake', () => {
    const [text] = judged({ ...set, params: { ...set.params, override: { triangles: TRIANGLES, materials_max: 3 } } }).found;
    expect(text).toMatch(/^materials_max: LOD 0 of car_LOD0 carries 5 materials, over vehicle's materials_max 3; fix: draw its parts with fewer/);
  });

  it('makes the same set of a car exported with a camera and a primitive of no faces', () => {
    const beside = changed(car(), ({ nodes, scenes, meshes, accessors }) => {
      scenes[0]!.nodes.push(nodes.push({ name: 'camera' }) - 1);
      meshes[0]!.primitives.push({ attributes: { POSITION: accessors.push({ ...accessors[0]!, count: 0 }) - 1 } });
    });
    expect(made(beside, within(TRIANGLES)).outputs['set']!.toString()).toBe(set.outputs['set']!.toString());
  });

  it('refuses a mesh it can\'t read whole, and says what to change', () => {
    const refusal = (change: Parameters<typeof changed>[1]): string | undefined => answered('parts.join', 'game-parts@1.0.0', {}, { mesh: changed(car(), change) }).refused;
    expect(refusal(({ meshes }) => { meshes[0]!.primitives[0]!.mode = 5; })).toMatch(/body.*triangle list/);
    expect(refusal(({ accessors, extensionsRequired }) => { delete accessors[0]!.bufferView; extensionsRequired.push('KHR_draco_mesh_compression'); })).toMatch(/KHR_draco_mesh_compression.*uncompressed/);
    expect(refusal(({ accessors }) => { accessors[0]!.sparse = { count: 1, indices: { bufferView: 0, componentType: 5123 }, values: { bufferView: 0 } }; })).toMatch(/body.*sparse/);
    expect(refusal((json) => { json.images = [{ name: 'paint', uri: 'paint.png' }]; })).toMatch(/paint.*inside the file/);
    expect(refusal(({ materials }) => { materials[1] = { name: 'rubber', occlusionTexture: { index: 0, texCoord: 1 } }; })).toMatch(/rubber.*second uv set/);
  });

  it('counts a wheel node that draws nothing as a missing wheel', () => {
    const emptied = changed(car(), ({ nodes, meshes }) => { meshes[nodes.find((n) => n.name === 'wheel_3')!.mesh!]!.primitives = []; });
    const missing = [car(3), emptied].map((mesh) => judged(made(mesh, within(TRIANGLES))).found.map((f) => f.slice(0, 160)));
    expect(missing).toEqual([0, 0].map(() => [expect.stringMatching(/^vehicle\.parts: .*needs 4 parts wheel_\*, where it has 3;/)]));
  });

  it('names the height of a car drawn in centimetres, and runs no job on it', () => {
    const large = made(changed(car(), ({ nodes }) => { nodes.find((n) => n.name === 'car')!.scale = [100, 100, 100]; }), within(TRIANGLES));
    expect(large.chain).toEqual([]);
    expect(judged(large).found.map((f) => f.slice(0, 120))).toEqual([expect.stringMatching(/^height: .*car is 105 m tall, off the recipe's 1\.05 m/)]);
  });

  it('asks for a name of its own for each part', () => {
    const twice = changed(car(), ({ nodes }) => { nodes.find((n) => n.name === 'wheel_1')!.name = 'wheel_0'; });
    expect(judged(made(twice, within(TRIANGLES))).found.map((f) => f.slice(0, 200))).toEqual([expect.stringMatching(/^vehicle\.parts: .*needs one part wheel_0, where it has 2;/)]);
  });

  it('names a car that stands beside its origin and a wheel whose name can\'t be an address, and runs no job on either', () => {
    const asked = [({ nodes }: Json) => { nodes.find((n) => n.name === 'car')!.translation = [5, 0, 3]; }, ({ nodes }: Json) => { nodes.find((n) => n.name === 'wheel_1')!.name = 'wheel_1#r'; }].map((change) => made(changed(car(), change), within(TRIANGLES)));
    expect(asked.map(({ chain }) => chain)).toEqual([[], []]);
    expect(asked.map((one) => judged(one).found.map((f) => f.slice(0, 200)))).toEqual([
      [expect.stringMatching(/^pivot: .*car stands 4\.272 m from its origin/)],
      [expect.stringMatching(/^vehicle\.parts: .*needs wheel names without # or \/, where it has wheel_1#r;/)],
    ]);
  });

  it('names the simplify job when a budget too small for round wheels cuts them', () => {
    expect(judged(made(car(), within([1000, 800, 600, 500]))).found.find((f) => f.startsWith('wheel.pivot'))).toMatch(/comes from simplify on meshoptimizer@1\.3\.1 \(key [0-9a-f]+\), on the input mesh/);
  });
});

describe('simplify on a body whose faces fold as they are cut', () => {
  const RATIOS = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => Math.SQRT1_2 ** k);
  const ring = (sides: number, at: (angle: number) => V): V[] => { const points = steps(sides - 1).map((k) => at((2 * Math.PI * k) / sides)); return [...points, points[0]!]; };
  const levelsOf = (...materials: V[][][]): { triangles: number[]; found: string[] } => {
    const mesh = writeGlb([{ name: 'body', primitives: materials.map((faces, i) => primitive(i, faces)) }]);
    const { lods, receipt } = ran('simplify', 'meshoptimizer@1.3.1', { levels: RATIOS.map((ratio) => ({ ratio })), error: 1 }, { mesh });
    const { levels } = JSON.parse(receipt!.toString()) as { levels: { triangles: number }[] };
    return { triangles: levels.map((l) => l.triangles), found: shadingHeld('simplify', [['mesh', mesh]], [['lods', lods!, true]]).found };
  };

  const rough = (seed: number): V[][] => {
    const off = (): number => { seed = (seed * 48_271) % 2_147_483_647; return 0.08 * (seed / 2_147_483_647 - 0.5); };
    return quads(steps(30).map((i) => {
      const wide = Math.sin(Math.PI * (0.05 + 0.03 * i));
      return ring(40, (a) => [0.9 * wide * Math.cos(a), 0.5 * wide * Math.sin(a), 2 * Math.cos(Math.PI * (0.05 + 0.03 * i))].map((x) => x + off()));
    }));
  };

  it('takes a rough body, as a scan gives, to every level asked for with no fold left in it', () => {
    const { triangles, found } = levelsOf(rough(1));
    expect(found).toEqual([]);
    expect(triangles.map((n, i) => n <= RATIOS[i]! * rough(1).length), triangles.join(', ')).toEqual(RATIOS.map(() => true));
  });

  it('leaves no fold where the two materials of a rough body meet', () => {
    const both = [1, 2, 3, 4].map((seed) => { const faces = rough(seed); return levelsOf(faces.filter((_, i) => i % 80 < 40), faces.filter((_, i) => i % 80 >= 40)); });
    expect(both.flatMap(({ found }) => found)).toEqual([]);
  });

  it('gives no level of a thin bent tube more triangles than the one before it', () => {
    const { triangles, found } = levelsOf(quads(steps(12).map((i) => ring(12, (a) => { const [r, at] = [0.4 + 0.01 * Math.cos(a), (Math.PI * i) / 12]; return [r * Math.cos(at), r * Math.sin(at), 0.01 * Math.sin(a)]; }))));
    expect(found).toEqual([]);
    expect(triangles).toEqual(triangles.toSorted((a, b) => b - a));
  });
});

describe('parts.lay lays a mesh flat for the unwrap job', () => {
  const chartsOf = (height: (x: number, z: number) => number): number => {
    const panel = quads(steps(60).map((i) => steps(60).map((j) => [i / 20, height(i / 20, j / 20), j / 20])));
    const { mesh } = ran('parts.lay', 'game-parts@1.0.0', { texel_density: 64, resolution: 1024, padding: 4 }, { mesh: writeGlb([{ name: 'panel', primitives: [primitive(0, panel)] }]) });
    return new Set(primitivesOf(readGlb(mesh!), 0)[0]!.attributes['POSITION']!.map(([, , chart]) => chart)).size;
  };

  it('keeps a panel with small dents in one chart, and gives the sides of a deep dish charts of their own', () => {
    expect(chartsOf((x, z) => (Math.round(20 * x) % 12 === 6 && Math.round(20 * z) % 12 === 6 ? 0.05 : 0))).toBe(1);
    expect(chartsOf((x, z) => Math.max(0, Math.min(0.5, 2 * (0.75 - Math.max(Math.abs(x - 1.5), Math.abs(z - 1.5))))))).toBeGreaterThan(4);
  });

  it('scales three panels 1 m high, whose order in the packing is settled by rounding, to fit its square', () => {
    const square = { texel_density: 64, resolution: 128, padding: 4 };
    const panels = [1.25, 0.375, 0.75].flatMap((wide, i) => quads([0, wide].map((y) => [[2 * i, y, 0], [2 * i + 1, y, 0]])));
    const { mesh } = ran('parts.lay', 'game-parts@1.0.0', square, { mesh: writeGlb([{ name: 'panels', primitives: [primitive(0, panels)] }]) });
    const { receipt } = ran('unwrap', 'planar-unwrap@1.0.1', { uv: 'uv1', rotate_charts: false, ...square }, { mesh: mesh! });
    expect((JSON.parse(receipt!.toString()) as { extent_px: number }).extent_px).toBeLessThanOrEqual(square.resolution);
  });
});

describe('a prop', () => {
  const PROP = { class: 'prop', prompt: 'a crate', height: 1, budget: 'small_prop' };
  const LAID = { uv: 'uv1', texel_density: 128, resolution: 1024, padding: 4 };
  const domed = ([x, y, z]: V): V => { const by = 1 + 0.02 * (0.75 - x! ** 2 - (y! - 0.5) ** 2 - z! ** 2); return [x! * by, 0.5 + (y! - 0.5) * by, z! * by]; };
  const crate = (stored = (p: Primitive): Primitive => p, across = 1): Buffer => writeGlb([{ name: 'crate', primitives: [stored(primitive(0, boxed([0, 0.5, 0], [1, 1, 1], across).map((face) => face.map(domed))))] }], coated);
  const needing = (mesh: Buffer): Buffer => changed(mesh, ({ extensionsRequired }) => { extensionsRequired.push(CLEARCOAT, 'KHR_mesh_quantization'); });

  it('declares the extensions its materials use, and requires those its source required, in every job that writes a mesh', () => {
    const mesh = needing(crate(flatShaded));
    const { mesh: laid } = ran('unwrap', 'xatlas@1.1.0', LAID, { mesh });
    const { mesh: planar } = ran('unwrap', 'planar-unwrap@1.0.1', LAID, { mesh });
    const { mesh: shaded } = ran('tangents', 'mikktspace@1.0.1', { uv: 'uv1' }, { mesh: laid! });
    const { lods } = ran('simplify', 'meshoptimizer@1.3.1', { levels: [{ ratio: 1 }] }, { mesh: laid! });
    const { asset } = ran('asset.game', 'asset-game@1.2.0', PROP, { mesh, lod0: laid!, lods: lods! });
    expect([laid, planar, shaded, lods].map((made) => { const { extensionsUsed, extensionsRequired } = readGlb(made!).json; return [extensionsUsed, extensionsRequired]; })).toEqual([0, 0, 0, 0].map(() => [[CLEARCOAT], [CLEARCOAT]]));
    expect(readGlb(asset!).json.extensionsUsed).toEqual([CLEARCOAT]);
  });

  it('is thinned as far when its faces share no corner', () => {
    const [shared, parted] = [(p: Primitive): Primitive => p, apart].map((stored) => made(crate(stored, 11), PROP, 'asset-game@1.2.0'));
    const levels = ({ outputs }: Made): number[] => (JSON.parse(outputs['set']!.toString()) as { lods: { triangles: number }[] }).lods.map(({ triangles }) => triangles);
    expect(judged(parted!).found).toEqual([]);
    expect(levels(parted!)).toEqual(levels(shared!));
  });

  it('is refused by name when its vertices are stored as sparse changes', () => {
    const mesh = changed(crate(), ({ accessors }) => { accessors[0]!.sparse = { count: 1, indices: { bufferView: 1, componentType: 5125 }, values: { bufferView: 0 } }; });
    expect(answered('asset.game', 'asset-game@1.2.0', PROP, { mesh, '#plan': Buffer.from(JSON.stringify({ given: { mesh: { sha256: digest(mesh) } } })) }).refused).toMatch(/accessor 0.*sparse/);
  });
});
