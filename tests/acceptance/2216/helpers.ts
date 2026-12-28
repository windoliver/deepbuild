import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { find, prop, readOgawa, valueAt, type Prop as ReadProp } from '../5509/abc.ts';
import { abcToolOrBlocked, convertAlembic, openWorld, output, stored, storedReceipt, type Outcome, type World } from '../1990/helpers.ts';
import type { Answer, Route } from '../1990/twins.ts';
import { POD, f32s, f64s, i32s, writeArchive, type ArrayProp, type Prop } from './abc.ts';
import { writeSequence, type Vec3 } from './glb.ts';

export const AC1 = 'AC1 #2216.f7b4b2ad';
export const AC2 = 'AC2 #2216.22564d4b';
export const AC3 = 'AC3 #2216.65cab5d5';
export const CLOTH = '/cloth/clothShape';
export const RATE = 24;
export const SAMPLES = 120;
const COLS = 40;
const ROWS = 25;
const WRITER = 'acceptance 2216';

const vertices = Array.from({ length: COLS * ROWS }, (_, v) => ({ c: v % COLS, j: Math.floor(v / COLS) }));
const times = Array.from({ length: SAMPLES }, (_, i) => i / RATE);
export const positionsAt = (t: number): Vec3[] => vertices.map(({ c, j }) => [0.5 * t + 0.025 * c, 1 + 0.1 * Math.sin(2 * Math.PI * (t + 0.025 * c)), 0.025 * j]);
const velocitiesAt = (t: number): Vec3[] => vertices.map(({ c }) => [0.5, 0.2 * Math.PI * Math.cos(2 * Math.PI * (t + 0.025 * c)), 0]);
const uvOf = (v: number): [number, number] => [vertices[v]!.c / (COLS - 1), vertices[v]!.j / (ROWS - 1)];
const quads: number[][] = [];
for (let j = 0; j < ROWS - 1; j++) for (let c = 0; c < COLS - 1; c++) { const v = j * COLS + c; quads.push([v, v + 1, v + COLS + 1, v + COLS]); }
const corners = quads.flat();

export type Extra = 'velocities' | 'Cd' | 'wetness';
export type Carried = 'uv' | Extra;
const arr = (name: string, pod: number, extent: number, meta: string, homogenous: boolean, samples: Buffer[]): ArrayProp => ({ name, array: true, pod, extent, meta, homogenous, sampling: 1, samples });
const geomParam = (extent: number, extra: string) => `arrayExtent=1;geoScope=vtx;${extra}isGeomParam=true;podExtent=${extent};podName=float32_t`;

export function writeCloth(extras: Carried[], tag = ''): Buffer {
  const every = (f: (t: number) => number[]) => times.map((t) => f32s(f(t)));
  const box = (t: number) => { const P = positionsAt(t); const xs = [0, 1, 2].map((k) => P.map((p) => p[k]!)); return [...xs.map((v) => Math.min(...v)), ...xs.map((v) => Math.max(...v))]; };
  const geom: Prop[] = [
    { name: '.selfBnds', array: false, pod: POD.float64, extent: 6, meta: 'interpretation=box', homogenous: true, sampling: 1, samples: times.map((t) => f64s(box(t))) },
    arr('P', POD.float32, 3, 'geoScope=vtx;interpretation=point', false, every((t) => positionsAt(t).flat())),
    arr('.faceIndices', POD.int32, 1, '', true, times.map(() => i32s(corners))),
    arr('.faceCounts', POD.int32, 1, '', true, times.map(() => i32s(quads.map((q) => q.length)))),
  ];
  if (extras.includes('uv')) geom.push(arr('uv', POD.float32, 2, 'arrayExtent=1;geoScope=fvr;interpretation=vector;isGeomParam=true;podExtent=2;podName=float32_t', false, every(() => corners.flatMap(uvOf))));
  if (extras.includes('velocities')) geom.push(arr('.velocities', POD.float32, 3, 'geoScope=vtx;interpretation=vector', false, every((t) => velocitiesAt(t).flat())));
  const arb: Prop[] = [];
  if (extras.includes('Cd')) arb.push(arr('Cd', POD.float32, 3, geomParam(3, 'interpretation=rgb;'), false, every(() => vertices.flatMap(({ c, j }) => [c / (COLS - 1), j / (ROWS - 1), 0.5]))));
  if (extras.includes('wetness')) arb.push(arr('wetness', POD.float32, 1, geomParam(1, ''), false, every((t) => vertices.map(({ j }) => (j / (ROWS - 1)) * (1 - t)))));
  if (arb.length) geom.push({ name: '.arbGeomParams', meta: '', props: arb });
  const shape = {
    name: 'clothShape', meta: 'schema=AbcGeom_PolyMesh_v1;schemaBaseType=AbcGeom_GeomBase_v1;schemaObjTitle=AbcGeom_PolyMesh_v1:.geom',
    props: [{ name: '.geom', meta: 'schema=AbcGeom_PolyMesh_v1;schemaBaseType=AbcGeom_GeomBase_v1', props: geom }], children: [],
  };
  const cloth = { name: 'cloth', meta: 'schema=AbcGeom_Xform_v3;schemaObjTitle=AbcGeom_Xform_v3:.xform', props: [{ name: '.xform', meta: 'schema=AbcGeom_Xform_v3', props: [] }], children: [shape] };
  return writeArchive([cloth], [{ count: SAMPLES, step: 1 / RATE }], `${WRITER} ${extras.join(' ') || 'plain'}${tag}`);
}

export const FULL = writeCloth(['uv', 'velocities', 'Cd', 'wetness']);
export const PLAIN = writeCloth(['uv']);
const BARE = writeCloth([]);

export function checkFixture(): void {
  const repo = readOgawa(readFileSync(new URL('../../../packages/jobs/asset-tools/fixtures/convert/cloth.abc', import.meta.url)));
  const theirs = find(repo, CLOTH)!;
  const theirGeom = prop(theirs.props, '.geom')!;
  const like = (p: ReadProp) => ({ kind: p.kind, pod: p.pod, extent: p.extent, meta: p.meta, homogenous: p.homogenous, timed: p.sampling > 0 });
  for (const [bytes, extras] of [[FULL, ['.velocities', '.arbGeomParams']], [PLAIN, []]] as const) {
    const a = readOgawa(bytes);
    expect([a.head, a.roots, a.library], 'the cloth has the Ogawa header and archive layout cloth.abc has').toEqual([repo.head, repo.roots, repo.library]);
    expect(find(a, '/cloth')?.meta).toBe(find(repo, '/cloth')?.meta);
    const shape = find(a, CLOTH)!;
    expect(shape.meta, `${CLOTH} carries the PolyMesh schema as cloth.abc writes it`).toBe(theirs.meta);
    const geom = prop(shape.props, '.geom')!;
    expect(geom.meta).toBe(theirGeom.meta);
    expect(geom.props.map((p) => p.name), 'the cloth carries P, its faces, one UV set and the arrays this test writes').toEqual(['.selfBnds', 'P', '.faceIndices', '.faceCounts', 'uv', ...extras]);
    for (const name of ['.selfBnds', 'P', '.faceIndices', '.faceCounts', 'uv']) expect(like(prop(geom.props, name)!), `${name} is laid out as cloth.abc's`).toEqual(like(prop(theirGeom.props, name)!));
    const P = prop(geom.props, 'P')!;
    expect([P.samples, a.samplings[P.sampling]!.perCycle]).toEqual([SAMPLES, 1 / RATE]);
    expect(valueAt(P, 7), 'sample 7 holds the cloth at 7/24 s').toEqual(positionsAt(7 / RATE).flat().map(Math.fround));
    expect(valueAt(prop(geom.props, 'uv')!, 0).length).toBe(corners.length * 2);
    if (extras.length) {
      expect(valueAt(prop(geom.props, '.velocities')!, 3).length).toBe(COLS * ROWS * 3);
      const arb = prop(geom.props, '.arbGeomParams')!;
      expect(arb.props.map((p) => [p.name, p.extent, valueAt(p, 0).length])).toEqual([['Cd', 3, COLS * ROWS * 3], ['wetness', 1, COLS * ROWS]]);
    }
  }
}

export interface Row { path: string; kind: string; state: string; why: string }
type Paths = Record<Carried, string>;
export const FORMS: Record<string, Paths> = {
  'object/name': { uv: `${CLOTH}/uv`, velocities: `${CLOTH}/.velocities`, Cd: `${CLOTH}/Cd`, wetness: `${CLOTH}/wetness` },
  'object/bare name': { uv: `${CLOTH}/uv`, velocities: `${CLOTH}/velocities`, Cd: `${CLOTH}/Cd`, wetness: `${CLOTH}/wetness` },
  'object/.arbGeomParams/name': { uv: `${CLOTH}/uv`, velocities: `${CLOTH}/.velocities`, Cd: `${CLOTH}/.arbGeomParams/Cd`, wetness: `${CLOTH}/.arbGeomParams/wetness` },
  'object/.geom/name': { uv: `${CLOTH}/.geom/uv`, velocities: `${CLOTH}/.geom/.velocities`, Cd: `${CLOTH}/.geom/.arbGeomParams/Cd`, wetness: `${CLOTH}/.geom/.arbGeomParams/wetness` },
};
export const OBJECT_ROW: Row = { path: CLOTH, kind: 'object', state: 'kept', why: 'a polygon mesh with one topology, written as a mesh sequence' };
export const arrayRow = (paths: Paths, a: Carried, state = a === 'uv' ? 'kept' : 'dropped'): Row =>
  ({ path: paths[a], kind: 'attribute', state, why: state === 'kept' ? 'the first UV set, written as TEXCOORD_0' : `a mesh sequence holds positions with uv0 and indices from the first sample, so it doesn't hold ${a}` });
export const receipt = (rows: Row[]) => Buffer.from(JSON.stringify({ frame_rate: RATE, start: 0, frames: SAMPLES, contents: rows }));

const WINDINGS: Record<string, (q: number[]) => number[]> = {
  kept: ([a, b, c, d]) => [a!, b!, c!, a!, c!, d!],
  reversed: ([a, b, c, d]) => [c!, b!, a!, d!, c!, a!],
};
const meshes = new Map<string, Buffer>();
export const sequenceIn = (winding: string): Buffer => {
  if (!meshes.has(winding)) meshes.set(winding, writeSequence({ path: CLOTH, rate: RATE, frames: times.map(positionsAt), indices: quads.flatMap(WINDINGS[winding]!), uv: vertices.map((_, v) => uvOf(v)) }));
  return meshes.get(winding)!;
};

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

const NAME: Record<Carried, RegExp> = { uv: /\buv\b/, velocities: /velocities/, Cd: /\bCd\b/, wetness: /\bwetness\b/ };
export const namesArray = (found: Finding[], a: Carried) => found.some((f) => f.message.includes(CLOTH) && NAME[a].test(f.message));
export const shown = (found: Finding[]) => (found.length ? found.map((f) => `${f.check}: ${f.message}`).join(' | ').slice(0, 1500) : 'no finding');

export interface Case { source: Buffer; honest: (paths: Paths) => Row[]; plant: (paths: Paths) => Row[]; names: Carried }
export async function caught(check: Checks, c: Case): Promise<string[]> {
  const problems: string[] = [];
  let passed = 0;
  let last: Finding[] = [];
  for (const winding of Object.keys(WINDINGS)) {
    for (const [form, paths] of Object.entries(FORMS)) {
      const mesh = sequenceIn(winding);
      last = await check(c.source, { mesh, receipt: receipt(c.honest(paths)) });
      if (last.length) continue;
      passed++;
      const found = await check(c.source, { mesh, receipt: receipt(c.plant(paths)) });
      if (!namesArray(found, c.names)) problems.push(`${winding} winding, ${form} paths: the plant isn't failed naming ${CLOTH}'s ${c.names}: ${shown(found)}`);
    }
  }
  if (!passed) problems.push(`the job's checks fail the honest convert in every winding and path form, the last with: ${shown(last)}`);
  return problems;
}

const withRows = (o: Outputs, f: (rows: Row[]) => Row[]): Outputs => ({ ...o, receipt: receipt(f(JSON.parse(o.receipt.toString('utf8')).contents as Row[])) });
export const TWINS: Record<string, Checks> = {
  arraysUnread: (_source, o) => jobChecks(BARE, o),
  keptUnprobed: (source, o) => jobChecks(source, withRows(o, (rows) => rows.map((r) => (r.kind === 'attribute' ? { ...r, state: 'dropped' } : r)))),
  unnamed: async (source, o) => (await jobChecks(source, o)).map((f) => ({ ...f, message: f.message.replaceAll(CLOTH, 'a mesh').replace(/\.?\b(uv|velocities|Cd|wetness)\b/g, 'an array') })),
  refusesKeptArrays: async (source, o) => [
    ...(await jobChecks(source, o)),
    ...(JSON.parse(o.receipt.toString('utf8')).contents as Row[]).filter((r) => r.kind === 'attribute' && r.state === 'kept').map((r) => ({ check: 'convert.glb', message: `the array ${r.path} is kept, and a mesh sequence keeps none` })),
  ],
};

const RUNNER = process.env.DEEP_PRIVATE_RUNNER ?? join(homedir(), '.deepbuild', 'private-runner');
export async function realConvert(files: { name: string; bytes: Buffer; plant?: Route }[]): Promise<World> {
  if (!existsSync(join(RUNNER, 'serve.mjs'))) {
    throw Error(`BLOCKED: no qualified Alembic convert tool: install the private runner holding abc-convert@1.8.12 (at $DEEP_PRIVATE_RUNNER, else ~/.deepbuild/private-runner) so the real convert job runs on ${CLOTH}; this is not a pass`);
  }
  const w = await openWorld(files);
  abcToolOrBlocked(w);
  return w;
}

const fromB64 = (text: unknown): Buffer => Buffer.from(typeof text === 'string' ? text : '', 'base64');
export const plantRows = (f: (rows: Row[]) => Row[]): Route => async (body, forward) => {
  const answer: Answer = await forward(body);
  if (answer.status !== 200) return answer;
  let rows: Row[] = [];
  let written: { contents?: Row[] } = {};
  try { written = JSON.parse(fromB64(answer.body.outputs?.receipt).toString('utf8')); rows = written.contents ?? []; } catch { rows = []; }
  const planted = Buffer.from(JSON.stringify({ ...written, contents: f(rows) })).toString('base64');
  return { status: 200, body: { ...answer.body, outputs: { ...answer.body.outputs, receipt: planted } } };
};
export const isArray = (r: Row, a: Carried) => r.path.startsWith(CLOTH) && r.path !== CLOTH && NAME[a].test(r.path.slice(CLOTH.length));

export function contentsOf(w: World, o: Outcome): Row[] {
  const rows = storedReceipt(w, o).contents;
  return Array.isArray(rows) ? rows : [];
}
export function expectRows(rows: Row[], arrays: Carried[]): void {
  expect(rows.filter((r) => r.path === CLOTH), `the object row #1990 gives ${CLOTH}`).toEqual([expect.objectContaining({ kind: 'object', state: 'kept' })]);
  const more = rows.filter((r) => r.path !== CLOTH);
  expect(more.length, `one more row for each array: ${JSON.stringify(more)}`).toBe(arrays.length);
  for (const a of arrays) {
    const row = more.filter((r) => isArray(r, a));
    expect(row, `one ${a} row, its path ${CLOTH} with the array's name`).toHaveLength(1);
    expect(row[0]!.kind).toBe('attribute');
    expect(row[0]!.state).toBe(a === 'uv' ? 'kept' : 'dropped');
    if (a !== 'uv') expect(row[0]!.why, `the ${a} row's why says a mesh sequence doesn't hold it`).toMatch(/mesh sequence/i);
  }
}
export const reasonNames = (o: Outcome, a: Carried) => namesArray([{ check: 'job', message: `${String(o.value.reason ?? '')} ${o.text}` }], a);
export { convertAlembic, output, stored, type Outcome, type World };
