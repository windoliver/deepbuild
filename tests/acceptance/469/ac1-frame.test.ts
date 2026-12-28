import { describe, expect, it } from 'vitest';
import { INCH_CUBE, readGlb, type Vec3 } from './cad.ts';
import { AC, OCCT, TIMEOUT, brief, failedOn, hubOf, installStub, ok, outputsOf, proof, runJob, statusOf, stored } from './helpers.ts';

const INCH = 0.0254;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

describe(`${AC[1]} A cube modeled 1 in on a side with z up imports as a 0.0254 m cube whose top faces +Y`, () => {
  it(`${AC[1]} the 1 in cube with z up, tessellated through ${OCCT}, is kept as a 0.0254 m mesh whose top faces +Y`, async () => {
    const w = await hubOf('main');
    await installStub(w, { tool: OCCT, models: [INCH_CUBE] });
    const r = await runJob(w, OCCT, INCH_CUBE);
    proof('ac1-cube.json', r.outcome.value);
    expect(statusOf(r.outcome), `the cube's job is done: ${brief(r)}`).toBe('done');
    const bytes = stored(w, outputsOf(r.outcome).mesh ?? '');
    ok(bytes ? '' : `the evidence store holds no mesh under ${outputsOf(r.outcome).mesh}`, 'the mesh is kept by hash');
    const nodes = readGlb(bytes!);
    expect(nodes.map((n) => n.name), 'one node, the part cube').toEqual(['cube']);
    const points = nodes[0]!.positions;
    for (const k of [0, 1, 2]) {
      const values = points.map((p) => p[k]!);
      expect(near(Math.max(...values) - Math.min(...values), INCH), `the cube spans 0.0254 m along axis ${k}`).toBe(true);
    }
    const top = Math.max(...points.map((p) => p[1]));
    const faces = nodes[0]!.triangles.filter((t) => t.every((i) => near(points[i]![1], top)));
    expect(faces.length, 'the top is two or more triangles at the highest y').toBeGreaterThanOrEqual(2);
    for (const [a, b, c] of faces) {
      const n = cross(sub(points[b]!, points[a]!), sub(points[c]!, points[a]!));
      expect(n[1] / Math.hypot(...n), 'each top triangle faces +Y').toBeCloseTo(1, 6);
    }
  }, TIMEOUT);

  it(`${AC[1]} the planted inch-as-metre@1.0.0 and z-up-kept@1.0.0, which skip the file's unit or its up axis, each fail tessellate.frame naming a vertex and keep nothing`, async () => {
    const w = await hubOf('main');
    const seen: Record<string, unknown> = {};
    for (const [tool, twist] of [['inch-as-metre@1.0.0', { scale: 1 }], ['z-up-kept@1.0.0', { keepZ: true }]] as const) {
      const stub = await installStub(w, { tool, models: [INCH_CUBE], twist });
      const r = await runJob(w, tool, INCH_CUBE);
      seen[tool] = r.outcome.value;
      ok(failedOn(r, 'tessellate.frame', /vertex/i, `the cube through ${tool}`), `${tool} fails tessellate.frame naming a vertex`);
      const mesh = stub.answers[INCH_CUBE.file]!.hashes.mesh!;
      expect(stored(w, mesh), `${tool}'s mesh ${mesh} isn't in the evidence store`).toBeNull();
    }
    proof('ac1-planted.json', seen);
  }, TIMEOUT);
});
