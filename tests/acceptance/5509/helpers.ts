import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { find, polyMesh, prop, readOgawa, writePolyMesh, type Archive, type Prop, type Vec3 } from './abc.ts';
import { readSequence, writeSequence, type Frame } from './glb.ts';
import { abcToolOrBlocked, convertAlembic, openWorld, output, stored, storedGlbs, storedReceipt, type Outcome, type World } from '../1990/helpers.ts';

export const AC1 = 'AC1 #5509.f57aa0cf';
export const AC2 = 'AC2 #5509.3d302ffc';
export const AC3 = 'AC3 #5509.bc93013d';
export const PATH = '/sheet';
export const RATE = 2; // samples 0.5 s apart
export const SQUARE: Vec3[] = [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]];
export const LIFTED: Vec3[] = [[0, 0, 0], [1, 0, 0], [1, 0.5, 1], [0, 0, 1]]; // corner 2 lifted 0.5 m
export const ORIGINAL = [0, 1, 2, 0, 2, 3];
export const CHANGED = [0, 1, 3, 1, 2, 3];
const WRITER = 'acceptance 5509';

const sheet = (second: number[]) => writePolyMesh('sheet', 1 / RATE, [{ P: SQUARE, counts: [3, 3], indices: ORIGINAL }, { P: LIFTED, counts: [3, 3], indices: second }], `${WRITER} ${second.join('')}`);
export const VALID = sheet(ORIGINAL);
export const CHANGED_SOURCE = sheet(CHANGED);

/** The fixture read back on its own and held to the layout of the repo's Alembic-written cloth.abc. */
export function checkFixture(): void {
  const cloth = readOgawa(readFileSync(new URL('../../../packages/jobs/asset-tools/fixtures/convert/cloth.abc', import.meta.url)));
  const shape = find(cloth, '/cloth/clothShape')!;
  const clothGeom = prop(shape.props, '.geom')!;
  const like = (p: Prop) => ({ name: p.name, kind: p.kind, pod: p.pod, extent: p.extent, meta: p.meta, homogenous: p.homogenous, sampling: p.sampling > 0 });
  for (const [bytes, second, indicesStored] of [[VALID, ORIGINAL, 1], [CHANGED_SOURCE, CHANGED, 2]] as const) {
    const a: Archive = readOgawa(bytes);
    expect([a.head, a.roots, a.library], 'the sheet has the Ogawa header and archive layout cloth.abc has').toEqual([cloth.head, cloth.roots, cloth.library]);
    const o = find(a, PATH)!;
    expect(o?.meta, 'the /sheet object carries the PolyMesh schema as cloth.abc writes it').toBe(shape.meta);
    const geom = prop(o.props, '.geom')!;
    expect(geom.meta).toBe(clothGeom.meta);
    for (const p of geom.props) expect(like(p), `${p.name} is laid out as cloth.abc's`).toEqual(like(prop(clothGeom.props, p.name)!));
    expect(prop(geom.props, '.faceCounts')!.constant, '.faceCounts is one constant sample reused at 0.5 s').toBe(true);
    expect(prop(geom.props, '.faceIndices')!.stored.length).toBe(indicesStored);
    const m = polyMesh(a, PATH);
    expect(m.times).toEqual([0, 0.5]);
    expect(m.samples).toEqual([{ P: SQUARE, counts: [3, 3], indices: ORIGINAL }, { P: LIFTED, counts: [3, 3], indices: second }]);
  }
}

// The converter's winding isn't fixed here: Alembic's order kept, or each triangle reversed.
export const WINDINGS: Record<string, (i: number[]) => number[]> = {
  kept: (i) => i,
  reversed: (i) => i.flatMap((_, k) => (k % 3 ? [] : [i[k + 2]!, i[k + 1]!, i[k]!])),
};
export const RECEIPT = Buffer.from(JSON.stringify({ frame_rate: RATE, start: 0, frames: 2, contents: [{ path: PATH, kind: 'object', state: 'kept', why: 'a polygon mesh with one topology, written as a mesh sequence' }] }));
export const glb = (frames: Frame[]) => writeSequence(PATH, RATE, frames);

// ---- the convert job's checks, reached through asset-tools' entry as the hub runs them ----

export interface Finding { check: string; message: string }
export type Outputs = { mesh: Buffer; receipt: Buffer };
export type Checks = (source: Buffer, outputs: Outputs) => Promise<Finding[]>;
type Run = (spec: object) => Promise<{ outcome: string; failures?: { message: string }[] }>;
let loaded: Promise<{ checks: Map<string, Run>; job: { input_checks?: string[]; output_checks: string[] } }> | undefined;

function extension() {
  loaded ??= (async () => {
    const checks = new Map<string, Run>();
    let job: { input_checks?: string[]; output_checks: string[] } | undefined;
    const deep = new Proxy({}, {
      get: (_t, name) => {
        if (name === 'then') return undefined;
        if (name === 'registerCheck') return async (n: string, fn: Run) => { checks.set(n, fn); };
        if (name === 'registerJob') return async (kind: string, d: typeof job) => { if (kind === 'convert') job = d; };
        return async () => undefined;
      },
    });
    const plugin = (await import('../../../packages/jobs/asset-tools/index.ts')) as { default: (deep: unknown) => Promise<void> };
    await plugin.default(deep);
    if (!job) throw Error('asset-tools registers no convert job');
    return { checks, job };
  })();
  return loaded;
}

/** Every input check, then every output check, of the convert job on {from: abc, to: glb}. */
export const jobChecks: Checks = async (source, outputs) => {
  const { checks, job } = await extension();
  const found: Finding[] = [];
  const params = { from: 'abc', to: 'glb' };
  const run = async (name: string, outs?: Outputs) => {
    const fn = checks.get(name);
    if (!fn) { found.push({ check: name, message: `${name} isn't registered` }); return; }
    const encoded = outs && Object.fromEntries(Object.entries(outs).map(([k, v]) => [k, v.toString('base64')]));
    const r = await fn({ kind: name, runner: 'abc-convert@1.8.12', inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: encoded ?? {}, job: { params, inputs: { file: source.toString('base64') } } });
    if (r.outcome !== 'passed') for (const f of r.failures?.length ? r.failures : [{ message: r.outcome }]) found.push({ check: name, message: f.message });
  };
  for (const c of job.input_checks ?? []) await run(c);
  if (!found.length) for (const c of job.output_checks) await run(c, outputs);
  return found;
};

/** A finding that names /sheet and the second sample (sample or frame 1, or its time 0.5 s). */
export const namesSheetAtHalf = (found: Finding[]) => found.some((f) => f.message.includes(PATH) && /\b(sample|frame) 1\b|\b0\.5 ?s\b/.test(f.message));
export const shown = (found: Finding[]) => (found.length ? found.map((f) => `${f.check}: ${f.message}`).join(' | ') : 'no finding');

// ---- planted twins: wrong check programs, each built on the job's checks ----

const reSource = (source: Buffer, corners: (s: number) => number[]) => {
  const m = polyMesh(readOgawa(source), PATH);
  return writePolyMesh('sheet', 1 / RATE, m.samples.map((s, i) => ({ ...s, indices: corners(i) })), `${WRITER} twin`);
};
const reGlb = (mesh: Buffer, frame: (f: { indices: number[]; P: Vec3[] }, i: number, all: { indices: number[]; P: Vec3[] }[]) => Frame) => {
  const s = readSequence(mesh, PATH);
  return writeSequence(PATH, s.rate, s.frames.map((f, i) => frame(f, i, s.frames)));
};
export const TWINS: Record<string, Checks> = {
  // compares counts: every sample's corners read as sample 0's
  cornersFromFirstSample: (source, o) => jobChecks(reSource(source, () => polyMesh(readOgawa(source), PATH).samples[0]!.indices), o),
  // checks the initial indices only: every frame read with frame 0's triangles
  firstFrameIndicesOnly: (source, o) => jobChecks(source, { ...o, mesh: reGlb(o.mesh, (f, _i, all) => ({ P: f.P, indices: all[0]!.indices })) }),
  // never reads a later frame's positions: each frame read as the source's sample
  framePositionsUnread: (source, o) => jobChecks(source, { ...o, mesh: reGlb(o.mesh, (f, i) => ({ P: polyMesh(readOgawa(source), PATH).samples[i]!.P, indices: f.indices })) }),
  // refuses as the job does, but names neither the object nor the sample
  unnamed: async (source, o) => (await jobChecks(source, o)).map((f) => ({ ...f, message: f.message.replaceAll(PATH, 'a mesh').replace(/\b(sample|frame) \d+/g, 'a $1').replace(/\d+(\.\d+)? ?s\b/g, 'some time') })),
  // refuses every mesh that moves, naming /sheet at sample 1
  refusesEveryChange: async (source, o) => [...(await jobChecks(source, o)), { check: 'convert.glb', message: `the mesh ${PATH} changes at sample 1 (at 0.5 s)` }],
};

// ---- the real convert job, end to end ----

const RUNNER = process.env.DEEP_PRIVATE_RUNNER ?? join(homedir(), '.deepbuild', 'private-runner');
export async function realConvert(files: Record<string, Buffer>): Promise<World> {
  if (!existsSync(join(RUNNER, 'serve.mjs'))) {
    throw Error(`BLOCKED: no qualified Alembic convert tool: install the private runner holding abc-convert@1.8.12 (at $DEEP_PRIVATE_RUNNER, else ~/.deepbuild/private-runner) so the real convert job runs on ${PATH}; this is not a pass`);
  }
  const w = await openWorld(Object.entries(files).map(([name, bytes]) => ({ name, bytes })));
  abcToolOrBlocked(w);
  return w;
}
export { convertAlembic, output, stored, storedGlbs, storedReceipt, type Outcome, type World };
