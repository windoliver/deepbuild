import { describe, expect, it } from 'vitest';

type Verdict = { outcome: string; failures: { message: string }[]; readings?: Record<string, number> };
type Check = (spec: unknown) => Promise<Verdict>;

const CORNERS = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1];
const SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
const FACES = SIDES.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]);
const cube = (name: string, x = 0, faces = FACES) => ({ name, primitives: [{ positions: CORNERS.map((v, i) => (i % 3 === 0 ? v + x : v)), indices: faces }] });
function glb(...nodes: ReturnType<typeof cube>[]): string {
  const chunks: Buffer[] = [];
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes: nodes.map((n, i) => ({ name: n.name, mesh: i })), meshes: [] as unknown[], accessors: [] as unknown[], bufferViews: [] as unknown[], buffers: [] as unknown[] };
  const add = (data: Buffer, accessor: Record<string, unknown>): number => {
    json.bufferViews.push({ buffer: 0, byteOffset: chunks.reduce((n, c) => n + c.length, 0), byteLength: data.length });
    chunks.push(data);
    return json.accessors.push({ bufferView: json.bufferViews.length - 1, ...accessor }) - 1;
  };
  for (const n of nodes) {
    const { positions, indices } = n.primitives[0]!;
    const position = add(Buffer.from(Float32Array.from(positions).buffer), { componentType: 5126, count: positions.length / 3, type: 'VEC3', min: [0, 0, 0].map((_, k) => Math.min(...positions.filter((_, i) => i % 3 === k))), max: [0, 0, 0].map((_, k) => Math.max(...positions.filter((_, i) => i % 3 === k))) });
    json.meshes.push({ primitives: [{ attributes: { POSITION: position }, indices: add(Buffer.from(Uint32Array.from(indices).buffer), { componentType: 5125, count: indices.length, type: 'SCALAR' }) }] });
  }
  const bin = Buffer.concat(chunks);
  json.buffers.push({ byteLength: bin.length });
  const text = Buffer.from(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4, ' '));
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + text.length + bin.length, 8); header.writeUInt32LE(text.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0); binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, text, binHeader, bin]).toString('base64');
}
const CLOSED = glb(cube('box'));
const OPEN = glb(cube('box', 0, FACES.slice(3)));

async function registered(plugin: string): Promise<{ checks: Map<string, Check>; firstCheck: Map<string, string> }> {
  const checks = new Map<string, Check>();
  const firstCheck = new Map<string, string>();
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerCheck') return async (kind: string, run: Check) => { checks.set(kind, run); };
      if (name === 'registerJob') return async (kind: string, d: { output_checks: string[] }) => { firstCheck.set(kind, d.output_checks[0]!); };
      return async () => undefined;
    },
  });
  const loaded = (await import(`../${plugin}/index.ts`)) as { default: (deep: unknown) => Promise<void> };
  await loaded.default(deep);
  return { checks, firstCheck };
}

const spec = (outputs: Record<string, string>) => ({ job: { params: {}, inputs: { mesh: CLOSED } }, outputs });

describe('unwrap, remesh and fracture hold their output to geometry.shading on their input', () => {
  it.each([
    ['unwrap', 'unwrap', (mesh: string) => ({ mesh })],
    ['asset-tools', 'remesh', (mesh: string) => ({ mesh })],
    ['asset-tools', 'fracture', (mesh: string) => ({ pieces: glb(cube('a'), cube('b', 1, mesh === OPEN ? FACES.slice(3) : FACES)), source: CLOSED })],
  ])('%s registers %s.shading as the kind\'s first output check, passing a closed output and failing one with open edges', async (plugin, kind, outputs) => {
    const { checks, firstCheck } = await registered(plugin);
    expect(firstCheck.get(kind)).toBe(`${kind}.shading`);
    const check = checks.get(`${kind}.shading`)!;

    const clean = await check(spec(outputs(CLOSED)));
    expect({ outcome: clean.outcome, failures: clean.failures.map((f) => f.message) }).toEqual({ outcome: 'passed', failures: [] });
    expect(clean.readings?.['shading.output.boundary_edges']).toBe(0);

    const open = await check(spec(outputs(OPEN)));
    expect(open.outcome).toBe('failed');
    expect(open.failures.map((f) => f.message).join('; ')).toMatch(new RegExp(`^${kind}'s output (mesh|pieces b) adds boundary_edges 0 → 3 at `));
    expect(open.readings?.['shading.output.boundary_edges']).toBe(3);
  });
});
