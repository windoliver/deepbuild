import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bones, coverage, hulls } from './check/mesh.mjs';
import { inventory } from './check/inventory.mjs';
import { recount } from './check/recount.mjs';
import { remeshError, remeshQuads, texturesHeld } from './check/remesh.mjs';
import { held } from './check/shading.mjs';
import { booleanHolds, fractureHolds } from './check/solid.mjs';
import { frameHolds, lookHolds, meshHolds } from './check/cad.mjs';
import { drainageHolds, volumeHolds } from './check/erode.mjs';
import { descends, grounded } from './check/hydro.mjs';
import { contentsHold, convertHolds, importHolds, occlusionHolds, sideHolds, unitsHold, videoHolds } from './check/outside.mjs';
import { plausibleHolds } from './check/material.mjs';
import { atlasTiles, castHolds, coverageHolds, edgesHold, framesHold, gridHolds, paddingHolds, seamsHold, type Seams, type Tile } from './check/pixel.mjs';

const PARAMS = {
  type: 'object',
  properties: {
    inputs: { type: 'object' },
    steps: { type: 'array', items: { type: 'object' } },
    key: { type: 'string' },
  },
  required: ['inputs', 'steps', 'key'],
  additionalProperties: false,
};
const OUTPUTS = { table: { media: 'text/csv' }, lineage: { media: 'application/json' }, receipt: { media: 'application/json' }, record: { media: 'application/json' } };

const FIXTURE_TABLE = 'site,region,staff,hours\nn1,north,3,12.5\nn2,north,4,30\ns1,south,2,8\n';
const FIXTURE_SHA = createHash('sha256').update(FIXTURE_TABLE).digest('hex');
const FIXTURE_META = JSON.stringify({ sites: { key: 'site', units: { staff: 'people', hours: 'hours' } } });
const FIXTURE_PARAMS = {
  inputs: { sites: FIXTURE_SHA },
  steps: [
    { derive: { per: { expr: 'hours / staff', unit: 'hours/people' } } },
    { group: { by: ['region'], agg: { staff: 'sum(staff)', hours: 'sum(hours)', sites: 'count', per: 'max(per)' } } },
    { rank: { by: 'hours', into: 'place' } },
  ],
  key: 'region',
};
const FIXTURE_LINEAGE = JSON.stringify({
  format: 1, key: 'region', inputs: { sites: { sha256: FIXTURE_SHA, key: 'site' } },
  columns: {
    region: { unit: null, reads: [{ input: 'sites', column: 'region' }] }, staff: { unit: 'people', reads: [{ input: 'sites', column: 'staff' }] },
    hours: { unit: 'hours', reads: [{ input: 'sites', column: 'hours' }] }, sites: { unit: 'count', reads: [{ input: 'sites', column: 'region' }] },
    per: { unit: 'hours/people', reads: [{ input: 'sites', column: 'hours' }, { input: 'sites', column: 'staff' }] },
    place: { unit: null, reads: [{ input: 'sites', column: 'hours' }] },
  },
  rows: { north: { sites: ['n1', 'n2'] }, south: { sites: ['s1'] } },
});

interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, unknown>; inputs?: Record<string, string | string[]>; plant?: string } }
const bytes = (v: unknown): Buffer => Buffer.from(String(Array.isArray(v) ? v[0] ?? '' : v ?? ''), 'base64');

const MESH = { mesh: { media: 'model/gltf-binary' } };
const PROFILE = 'mesh/humanoid.json';
const PROFILE_BONES = (JSON.parse(readFileSync(new URL(`./${PROFILE}`, import.meta.url), 'utf8')) as { bones: Record<string, { required: boolean }> }).bones;
const HUMANOID = Object.keys(PROFILE_BONES);
const REQUIRED = HUMANOID.filter((b) => PROFILE_BONES[b]!.required);
const SHA = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const object = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object', properties, required, additionalProperties: false });
const IMPOSTOR = object({
  views: { type: 'integer', minimum: 1, maximum: 255 },
  size: { type: 'integer', minimum: 16, maximum: 8192 },
  maps: { type: 'array', items: { enum: ['base_color'] }, minItems: 1, uniqueItems: true },
  below_px: { type: 'integer', minimum: 1, maximum: 8192 },
}, ['views', 'size', 'maps']);
const CONVEX = object({
  max_hulls: { type: 'integer', minimum: 1, maximum: 255 },
  max_points: { type: 'integer', minimum: 4, maximum: 64 },
  threshold: { type: 'number', exclusiveMinimum: 0, maximum: 1 },
}, ['max_hulls', 'max_points', 'threshold']);
const BONE_MAP = object({
  profiles: { type: 'array', items: { enum: ['humanoid'] }, minItems: 1, uniqueItems: true },
  require: { type: 'array', items: { enum: HUMANOID }, uniqueItems: true, default: [] },
}, ['profiles']);
const RETARGET = object({
  from: object({ asset: SHA, animation: { type: 'string', minLength: 1 } }, ['asset', 'animation']),
  to: SHA,
  profile: { enum: ['humanoid'] },
  root: { enum: ['scale_by_hips', 'keep'], default: 'scale_by_hips' },
}, ['from', 'to', 'profile']);

const METRES = { type: 'number', minimum: 0 };
const POINT = { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 };
const NAVIGATE = object({
  form: { enum: ['grid', 'mesh'], default: 'mesh' },
  capsule: object({ radius: { type: 'number', exclusiveMinimum: 0 }, height: { type: 'number', exclusiveMinimum: 0 } }, ['radius', 'height']),
  climb: METRES,
  slope: { type: 'number', minimum: 0, maximum: 90, default: 45 },
  cell: { type: 'number', exclusiveMinimum: 0 },
  bounds: object({ min: POINT, max: POINT }, ['min', 'max']),
  water: object({ level: { type: 'number' } }, ['level']),
  classes: { type: 'array', items: object({ name: { type: 'string', pattern: '^[a-z][a-z0-9_]*$' }, slope: { type: 'number', minimum: 0, maximum: 90 }, climb: METRES, depth: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, slope_cost: { type: 'number', minimum: 0 } }, ['name', 'slope', 'climb', 'depth']) },
  links: object({
    jump: object({ rise: METRES, arc: object({ speed: { type: 'number', exclusiveMinimum: 0 }, height: { type: 'number', exclusiveMinimum: 0 }, air_jumps: { type: 'integer', minimum: 0, maximum: 255, default: 0 } }, ['speed', 'height']) }, ['rise']),
    drop: object({ fall: METRES }, ['fall']),
    wall: object({ on: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1, uniqueItems: true }, rise: { type: 'array', items: METRES, minItems: 2, maxItems: 2 }, reach: METRES }, ['on', 'rise']),
    span: METRES,
    ride: { type: 'array', maxItems: 16, items: object({ platform: { type: 'string', minLength: 1 }, ends: { type: 'array', items: POINT, minItems: 2, maxItems: 2 } }, ['platform', 'ends']) },
  }, []),
  tags: { type: 'object', propertyNames: { pattern: '^[a-z][a-z0-9_]{0,31}$' }, additionalProperties: object({ near_drop: METRES, inside: { type: 'array', items: object({ min: POINT, max: POINT }, ['min', 'max']), minItems: 1 } }, []) },
  shapes: { type: 'boolean' },
  tiled: object({ tile_size: { type: 'number', exclusiveMinimum: 0, default: 16 } }, []),
}, ['capsule', 'climb']);

const fixture = (name: string): { base64: string } => ({ base64: readFileSync(new URL(`./fixtures/${name}`, import.meta.url)).toString('base64') });
const expected = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const sha = (name: string): string => createHash('sha256').update(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))).digest('hex');

function verdict(name: string, found: string[], readings?: Record<string, number>) {
  return {
    outcome: found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null, ...(readings && { readings }),
    failures: found.map((message) => ({ test: name, file: 'check/mesh.mjs', line: 1, stack: null, assertion: true, message })),
  };
}
type Judged = string[] | { found: string[]; readings: Record<string, number> };
function meshCheck(name: string, judge: (params: Record<string, unknown>, spec: Spec) => Judged) {
  return async (spec: Spec) => {
    let judged: Judged;
    try {
      if (!spec?.job?.params) throw Error('the job\'s params are missing');
      judged = judge(spec.job.params, spec);
    } catch (e) {
      judged = [`${name}: the check can't read the job: ${e instanceof Error ? e.message : String(e)}`];
    }
    return Array.isArray(judged) ? verdict(name, judged) : verdict(name, judged.found, judged.readings);
  };
}

async function meshJobs(deep: any): Promise<void> {
  await deep.registerCheck('impostor.coverage', meshCheck('impostor.coverage', (p, s) => coverage(p, bytes(s.job?.inputs?.mesh), bytes(s.outputs?.atlas))));
  await deep.registerCheck('convex.hulls', meshCheck('convex.hulls', (p, s) => hulls(p, bytes(s.outputs?.shapes))));
  await deep.registerCheck('bone_map.required', meshCheck('bone_map.required', (p, s) => bones(p, bytes(s.job?.inputs?.mesh), bytes(s.outputs?.bone_map), s.job?.plant)));
  const kinds = [
    { kind: 'impostor', tool: 'impostor-ring@1.1.0', entry: 'run-impostor.mjs', params: IMPOSTOR, inputs: MESH, outputs: { atlas: { media: 'image/png' }, receipt: { media: 'application/json' } }, checks: ['impostor.coverage'],
      fixtures: [{ name: 'l-shape-4', params: { views: 4, size: 256, maps: ['base_color'] }, inputs: { mesh: fixture('l-shape.glb') }, expect: { receipt: expected('l-shape-4.impostor.json') } }] },
    { kind: 'convex', tool: 'coacd-wasm@1.1.0', entry: 'run-convex.mjs', params: CONVEX, inputs: MESH, outputs: { hulls: { media: 'model/gltf-binary' }, shapes: { media: 'application/json' } }, checks: ['convex.hulls'],
      fixtures: [{ name: 'l-shape', params: { max_hulls: 4, max_points: 32, threshold: 0.05 }, inputs: { mesh: fixture('l-shape.glb') }, expect: { shapes: expected('l-shape.convex.json') } }] },
    { kind: 'bone_map', tool: 'humanoid-map@1.1.0', entry: 'run-bone-map.mjs', params: BONE_MAP, inputs: MESH, outputs: { bone_map: { media: 'application/json' } }, checks: ['bone_map.required'], data: { 'profile.humanoid': PROFILE },
      fixtures: [{ name: 'small', params: { profiles: ['humanoid'], require: REQUIRED }, inputs: { mesh: fixture('small.glb') }, expect: { bone_map: expected('small.bone_map.json') } }] },
    { kind: 'retarget', tool: 'deep-retarget@1.1.0', entry: 'run-retarget.mjs', params: RETARGET, inputs: { from: MESH.mesh, to: MESH.mesh, from_map: { media: 'application/json' }, to_map: { media: 'application/json' } },
      outputs: { clip: { media: 'model/gltf-binary' }, receipt: { media: 'application/json' } }, checks: ['animation.loop', 'animation.contacts', 'animation.limits'], data: { 'profile.humanoid': PROFILE },
      fixtures: [{
        name: 'walker-to-small',
        params: { from: { asset: sha('walker.glb'), animation: 'walk' }, to: sha('small.glb'), profile: 'humanoid' },
        inputs: { from: fixture('walker.glb'), to: fixture('small.glb'), from_map: expected('walker.bone_map.json'), to_map: expected('small.bone_map.json') },
        expect: { receipt: expected('walker-to-small.retarget.json') },
      }] },
    { kind: 'navigate', tool: 'deep-navigate@1.0.0', dir: 'nav', entry: 'run-navigate.mjs', triples: ['arm64-darwin', 'x64-linux'], params: NAVIGATE, inputs: { from: { media: 'application/json', keep: { bodies: { kind: ['static', 'kinematic'] } } } }, outputs: { graph: { media: 'application/octet-stream' }, receipt: { media: 'application/json' }, shapes: { media: 'application/octet-stream', when: 'shapes' }, tiles: { media: 'application/json', when: 'tiled' }, 'tile.*': { media: 'application/octet-stream', when: 'tiled' } }, checks: [],
      fixtures: ['grid', 'mesh'].map((form) => ({ name: `room-${form}`, params: { form, capsule: { radius: 0.3, height: 1.8 }, climb: 0.35, cell: 0.1 }, inputs: { from: expected('room.world.json') }, expect: { receipt: expected(`room-${form}.navigate.json`) } })) },
  ];
  for (const k of kinds) {
    await deep.registerJob(k.kind, { schema: { params: k.params, inputs: k.inputs }, outputs: k.outputs, key: ['tool', 'params', 'inputs'], output_checks: k.checks, qualification: { fixtures: k.fixtures }, ...('data' in k && { data: k.data }) });
    await deep.registerJobTool(k.kind, { tool: k.tool, params: k.params, run: { dir: 'dir' in k ? k.dir : 'mesh', entry: k.entry }, qualification: { same_bytes: true, ...('triples' in k ? { triples: k.triples } : {}) } });
  }
}

const GLB = { media: 'model/gltf-binary' };
const JSON_FILE = { media: 'application/json' };
const BOOLEAN = object({
  base: SHA,
  ops: { type: 'array', minItems: 1, maxItems: 16, items: object({ op: { enum: ['union', 'difference', 'intersect'] }, with: SHA }, ['op', 'with']) },
  solver: { enum: ['manifold', 'exact'], default: 'manifold' },
  weld: { type: 'number', exclusiveMinimum: 0, maximum: 0.01, default: 0.00001 },
  parts: { enum: ['keep', 'merge'], default: 'keep' },
}, ['base', 'ops']);
const REMESH = object({
  mode: { enum: ['voxel', 'isotropic', 'quad'] },
  voxel: { type: 'number', exclusiveMinimum: 0 },
  target_edge: { type: 'number', exclusiveMinimum: 0 },
  faces: { type: 'integer', minimum: 6, maximum: 4294967295 },
  keep: { type: 'array', items: { type: 'string' }, uniqueItems: true, default: [] },
  sharp: { type: 'number', minimum: 0, maximum: 180, default: 30 },
  max_error: { type: 'number', exclusiveMinimum: 0, default: 0.005 },
}, ['mode']);
const FRACTURE = object({
  method: { enum: ['voronoi', 'clustered', 'radial', 'planar', 'slice', 'brick'] },
  sites: { oneOf: [{ type: 'integer', minimum: 1, maximum: 512 }, { type: 'array', items: POINT, minItems: 1, maxItems: 512 }] },
  levels: { type: 'integer', minimum: 1, maximum: 3, default: 1 },
  seed: { type: 'integer', minimum: 0 },
  noise: object({ amplitude: { type: 'number', minimum: 0, default: 0 }, frequency: { type: 'number', exclusiveMinimum: 0 } }, []),
  min_volume: { type: 'number', minimum: 0, default: 0 },
  inner_material: { type: 'string', minLength: 1 },
  connection: { enum: ['touching', 'delaunay'], default: 'touching' },
  hulls: object({ max_points: { type: 'integer', minimum: 4, maximum: 64 } }, ['max_points']),
}, ['method', 'sites', 'seed', 'hulls']);
const SIMULATE = object({
  engine: { type: 'string', minLength: 1 },
  sim: { enum: ['cloth', 'soft', 'liquid', 'smoke_2d', 'smoke_3d'] },
  span: { type: 'number', exclusiveMinimum: 0 },
  frame_rate: { type: 'number', exclusiveMinimum: 0 },
  seed: { type: 'integer', minimum: 0 },
  params: { type: 'object' },
}, ['engine', 'sim', 'span', 'frame_rate', 'seed']);
const RENDER = object({
  t: { type: 'number', minimum: 0 },
  camera: { type: 'string', minLength: 1 },
  size: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 16384 }, minItems: 2, maxItems: 2 },
  samples: { type: 'integer', minimum: 1, maximum: 65535, default: 256 },
  seed: { type: 'integer', minimum: 0 },
  denoise: { enum: ['oidn', 'none'], default: 'oidn' },
  device: { enum: ['cpu'], default: 'cpu' },
}, ['t', 'camera', 'size', 'seed']);
const LIGHT = object({
  probe: { type: 'string', minLength: 1 },
  rays: { type: 'integer', minimum: 1, maximum: 65536 },
  bounces: { type: 'integer', minimum: 0, maximum: 16 },
  seed: { type: 'integer', minimum: 0 },
}, ['probe', 'rays', 'bounces', 'seed']);
const SDF = object({
  mesh: { type: 'string', pattern: '^[0-9a-f]{64}$' },
  resolution: { type: 'integer', minimum: 8, maximum: 64, default: 32 },
}, ['mesh']);

const all = (v: unknown): Buffer[] => (Array.isArray(v) ? v : [v]).map((x) => Buffer.from(String(x ?? ''), 'base64'));
type Mesh = [string, Buffer, boolean?];
const shading = (kind: string, inputs: (s: Spec) => Mesh[], outputs: (s: Spec) => Mesh[]) => meshCheck(`${kind}.shading`, (_p, s) => held(kind, inputs(s), outputs(s), s.job?.plant));
const theMesh = (s: Spec): Mesh[] => [['mesh', bytes(s.job?.inputs?.mesh)]];

async function modelingJobs(deep: any): Promise<void> {
  await deep.registerCheck('boolean.shading', shading('boolean', (s) => [['base', bytes(s.job?.inputs?.base)], ...all(s.job?.inputs?.with).map((b, i): Mesh => [`with[${i}]`, b])], (s) => [['mesh', bytes(s.outputs?.mesh)]]));
  await deep.registerCheck('remesh.shading', shading('remesh', theMesh, (s) => [['mesh', bytes(s.outputs?.mesh)]]));
  await deep.registerCheck('fracture.shading', shading('fracture', theMesh, (s) => [['pieces', bytes(s.outputs?.pieces), true], ['source', bytes(s.outputs?.source)]]));
  await deep.registerCheck('boolean.result', meshCheck('boolean.result', (p, s) => {
    const solid = booleanHolds(p, [bytes(s.job?.inputs?.base), ...all(s.job?.inputs?.with)], bytes(s.outputs?.mesh));
    return { found: solid.found, readings: { 'boolean.tested': solid.tested, 'boolean.disagreed': solid.disagreed } };
  }));
  await deep.registerCheck('remesh.textures', meshCheck('remesh.textures', (_p, s) => texturesHeld('remesh', 'mesh', bytes(s.outputs?.mesh))));
  await deep.registerCheck('remesh.quad_ratio', meshCheck('remesh.quad_ratio', (p, s) => remeshQuads(p, bytes(s.outputs?.mesh))));
  await deep.registerCheck('remesh.error', meshCheck('remesh.error', (p, s) => remeshError(p, bytes(s.job?.inputs?.mesh), bytes(s.outputs?.mesh))));
  await deep.registerCheck('fracture.hulls', meshCheck('fracture.hulls', (p, s) => fractureHolds(p, bytes(s.job?.inputs?.mesh), bytes(s.outputs?.fracture), bytes(s.outputs?.source))));
  const simple = (name: string, params: Record<string, unknown>, input: Record<string, string | { base64: string }>) => [{ name, params, inputs: input, expect: {} }];
  const kinds = [
    { kind: 'boolean', tool: 'manifold-boolean@3.6.0', entry: 'run-boolean.mjs', params: BOOLEAN, inputs: { base: GLB, with: { ...GLB, many: true } }, outputs: { mesh: GLB, receipt: JSON_FILE }, checks: ['boolean.shading', 'boolean.result'],
      toolParams: { ...BOOLEAN, properties: { ...BOOLEAN.properties, solver: { enum: ['manifold'], default: 'manifold' } } },
      fixtures: [
        { name: 'block-slot', params: { base: sha('block.glb'), ops: [{ op: 'difference', with: sha('slot.glb') }] }, inputs: { base: fixture('block.glb'), with: [fixture('slot.glb')] }, expect: { receipt: expected('block-slot.boolean.json') } },
        { name: 'block-slot-exact', params: { base: sha('block.glb'), ops: [{ op: 'difference', with: sha('slot.glb') }], solver: 'exact' }, inputs: { base: fixture('block.glb'), with: [fixture('slot.glb')] }, expect: {} },
      ] },
    { kind: 'remesh', tool: 'deep-remesh@1.1.0', entry: 'run-remesh.mjs', params: REMESH, inputs: { mesh: GLB }, outputs: { mesh: GLB, report: JSON_FILE }, checks: ['remesh.shading', 'remesh.quad_ratio', 'remesh.error', 'remesh.textures'],
      fixtures: simple('block-quad', { mode: 'quad', faces: 96 }, { mesh: fixture('block.glb') }) },
    { kind: 'fracture', tool: 'deep-fracture@1.1.0', entry: 'run-fracture.mjs', params: FRACTURE, inputs: { mesh: GLB }, outputs: { pieces: GLB, fracture: JSON_FILE, source: GLB }, checks: ['fracture.shading', 'fracture.hulls'],
      fixtures: simple('block-4', { method: 'voronoi', sites: 4, seed: 1, hulls: { max_points: 16 } }, { mesh: fixture('block.glb') }) },
    { kind: 'light', tool: 'deep-light@1.2.0', entry: 'run-light.mjs', params: LIGHT, inputs: { scene: GLB, probe: JSON_FILE }, outputs: { grid: { media: 'application/octet-stream' } }, checks: [],
      fixtures: simple('block-2', { probe: 'probe', rays: 8, bounces: 1, seed: 1 }, { scene: fixture('block.glb'), probe: expected('block.probe.json') }) },
    { kind: 'mesh.sdf', tool: 'deep-sdf@1.0.0', entry: 'run-sdf.mjs', params: SDF, inputs: { mesh: GLB }, outputs: { field: { media: 'application/octet-stream' }, report: JSON_FILE }, checks: [],
      fixtures: simple('block-8', { mesh: sha('block.glb'), resolution: 8 }, { mesh: fixture('block.glb') }) },
  ];
  for (const k of kinds) {
    await deep.registerJob(k.kind, { schema: { params: k.params, inputs: k.inputs }, outputs: k.outputs, key: ['tool', 'params', 'inputs'], output_checks: k.checks, qualification: { fixtures: k.fixtures } });
    await deep.registerJobTool(k.kind, { tool: k.tool, params: 'toolParams' in k ? k.toolParams : k.params, run: { dir: 'mesh', entry: k.entry }, qualification: { same_bytes: true } });
  }
  await deep.registerJob('simulate', { schema: { params: SIMULATE, inputs: { from: GLB } }, outputs: { sequence: GLB }, key: ['tool', 'params', 'inputs'], output_checks: [],
    qualification: { fixtures: simple('block-cloth', { engine: 'ours', sim: 'cloth', span: 1, frame_rate: 24, seed: 1 }, { from: fixture('block.glb') }) } });
  await deep.registerJob('render', { schema: { params: RENDER, inputs: { scene: GLB } }, outputs: { still: { media: 'image/png' } }, key: ['tool', 'params', 'inputs'], output_checks: [], qualification: { fixtures: [] }, runner: true });
}

const TESSELLATE = object({
  from: { enum: ['step', 'brep', 'usd'] },
  units: { enum: ['m', 'cm', 'mm', 'in', 'from_file'], default: 'from_file' },
  up: { enum: ['y', 'z', 'from_file'], default: 'from_file' },
  error: { oneOf: [{ type: 'number', exclusiveMinimum: 0, maximum: 1 }, { type: 'string', pattern: '^\\s*[0-9]*\\.?[0-9]+(e-?[0-9]+)?\\s*(m|cm|mm|in)\\s*$' }], default: 0.001 },
  angle: { type: 'number', exclusiveMinimum: 0, maximum: 90, default: 15 },
  max_edge: { type: 'number', minimum: 0, default: 0 },
  heal: { type: 'boolean', default: false },
  parts: { enum: ['body', 'face_group'], default: 'body' },
  max_triangles: { type: 'integer', minimum: 1, maximum: 4294967295, default: 500000 },
  look: { type: 'string', pattern: '^(generated|[a-z0-9][a-z0-9_-]*@[0-9]+)$', default: 'generated' },
}, ['from']);
const files = (v: unknown): Buffer[] => (Array.isArray(v) ? v : []).map((x) => Buffer.from(String(x), 'base64'));

async function cadJob(deep: any): Promise<void> {
  await deep.registerCheck('tessellate.frame', meshCheck('tessellate.frame', (p, s) => frameHolds(p, bytes(s.job?.inputs?.file), bytes(s.outputs?.mesh))));
  await deep.registerCheck('tessellate.mesh', meshCheck('tessellate.mesh', (p, s) => meshHolds(p, bytes(s.outputs?.mesh), bytes(s.outputs?.report))));
  await deep.registerCheck('tessellate.look', meshCheck('tessellate.look', (p, s) => lookHolds(p, bytes(s.outputs?.mesh), bytes(s.outputs?.report), bytes(s.outputs?.look), files(s.job?.inputs?.look))));
  await deep.registerJob('tessellate', {
    schema: { params: TESSELLATE, inputs: { file: { media: 'application/octet-stream' }, look: { ...JSON_FILE, many: true } } },
    outputs: { mesh: GLB, report: JSON_FILE, look: JSON_FILE }, key: ['tool', 'params', 'inputs'], output_checks: ['tessellate.frame', 'tessellate.mesh', 'tessellate.look'],
    qualification: { fixtures: [{ name: 'cube-1in', params: { from: 'step' }, inputs: { file: fixture('cube-1in.step') }, expect: {} }] }, outside: true,
  });
}

const AXES = ['x', '-x', 'y', '-y', 'z', '-z'];
const CONVERT = object({
  from: { enum: ['fbx', 'obj', 'stl', 'ply', 'gltf', 'dae', 'kmz', '3ds', '3mf', 'amf', 'wrl', 'md2', 'ldr', 'mpd', 'bvh', 'abc', 'mtlx', 'lwo', 'mdd', 'vtk'] },
  to: { enum: ['glb', 'fbx'] },
  up: { enum: ['y', 'z'] },
  forward: { enum: AXES },
  unit_scale: { type: 'number', minimum: 0 },
  units: { enum: ['m', 'cm', 'mm', 'in'] },
  expect: object({ size: { type: 'number', exclusiveMinimum: 0 }, axis: { enum: ['largest', 'x', 'y', 'z'], default: 'largest' } }, ['size']),
  smoothing: { enum: ['face', 'edge', 'none'] },
  embed_textures: { type: 'boolean' },
  collision_prefix: { type: 'string' },
  lod_groups: { type: 'boolean' },
  add_leaf_bones: { type: 'boolean' },
  bake_anim: { type: 'boolean' },
  primary_bone_axis: { enum: AXES },
  secondary_bone_axis: { enum: AXES },
  material: { type: 'string', minLength: 1 },
  onto: SHA,
  parts: SHA,
  size: { type: 'integer', minimum: 1, maximum: 16384, default: 1024 },
  side: { type: 'array', items: { type: 'string', minLength: 1 } },
}, ['to']);
const PREVIEW = object({
  clip: { type: 'string', minLength: 1 },
  seconds: { type: 'number', minimum: 0 },
  size: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 16384 }, minItems: 2, maxItems: 2 },
  frame_rate: { type: 'number', minimum: 1 },
  camera: { type: 'string', minLength: 1 },
  engine: { type: 'string', minLength: 1 },
}, ['seconds', 'size', 'frame_rate', 'camera', 'engine']);
const OCCLUSION = object({
  size: { type: 'integer', minimum: 1, maximum: 16384 },
  samples: { type: 'integer', minimum: 1, maximum: 65535, default: 128 },
  padding: { type: 'integer', minimum: 0, maximum: 256, default: 8 },
  distance: { type: 'number', minimum: 0 },
  engine: { type: 'string', minLength: 1 },
}, ['size', 'distance', 'engine']);
const FILE = { media: 'application/octet-stream' };
const at = (name: string): { base64: string } => fixture(`convert/${name}`);
const contents = (...entries: [kind: string, path?: string][]) => ({ receipt: { contents: entries.map(([kind, path]) => ({ kind, ...(path !== undefined && { path }) })) } });
const unheld = (...names: string[]) => ({ receipt: { dropped: names.map((name) => ({ name })) } });
const CONVERT_FIXTURES = [
  { name: 'gltf-plate', params: { from: 'gltf', to: 'glb' }, inputs: { file: at('plate.gltf') }, expect: {}, rows: contents(['object', 'Plate'], ['material', 'Paint'], ['image', 'label']) },
  {
    name: 'obj-bracket', params: { from: 'obj', to: 'glb', side: ['bracket.mtl', 'paint.png'] }, inputs: { file: at('bracket.obj'), side: [at('bracket.mtl'), at('paint.png')] }, expect: {},
    rows: contents(['object', 'Bracket'], ['object', 'Rail'], ['material', 'Steel'], ['material', 'Paint'], ['image', 'paint.png']),
  },
  { name: 'stl-bracket', params: { from: 'stl', to: 'glb' }, inputs: { file: at('bracket.stl') }, expect: {}, rows: contents(['object']) },
  { name: 'ply-bracket', params: { from: 'ply', to: 'glb' }, inputs: { file: at('bracket.ply') }, expect: {}, rows: contents(['object']) },
  {
    name: 'fbx-crate', params: { from: 'fbx', to: 'glb', side: ['wood.png'] }, inputs: { file: at('crate.fbx'), side: [at('wood.png')] }, expect: {},
    rows: contents(['object', 'Crate'], ['material', 'Wood'], ['image', 'wood.png'], ['clip', 'Idle']),
  },
  { name: 'mtlx-tile', params: { from: 'mtlx', to: 'glb', material: 'M_tile', onto: sha('convert/tile.glb'), size: 16 }, inputs: { file: at('tile.mtlx'), onto: [at('tile.glb')] }, expect: {} },
  { name: 'bvh-walk', params: { from: 'bvh', to: 'glb', up: 'z' }, inputs: { file: at('walk.bvh') }, expect: {}, rows: contents(['clip', 'motion']) },
  { name: 'lwo-cube', params: { from: 'lwo', to: 'glb' }, inputs: { file: at('cube.lwo') }, expect: {}, rows: contents(['object', 'cube'], ['material', 'Red'], ['material', 'Blue']) },
  { name: 'mdd-block', params: { from: 'mdd', to: 'glb', onto: sha('block.glb') }, inputs: { file: at('block.mdd'), onto: [fixture('block.glb')] }, expect: {}, rows: contents(['clip', 'mdd']) },
  { name: 'vtk-sheet', params: { from: 'vtk', to: 'glb' }, inputs: { file: at('sheet.vtk') }, expect: {}, rows: contents(['object', 'sheet']) },
  { name: 'abc-cloth', params: { from: 'abc', to: 'glb' }, inputs: { file: at('cloth.abc') }, expect: {}, rows: contents(['object', '/cloth/clothShape'], ['attribute', '/cloth/clothShape/uv'], ['object', '/strand'], ['object', '/dust']) },
  { name: 'dae-robot-arm', params: { from: 'dae', to: 'glb' }, inputs: { file: at('robot-arm.dae') }, expect: {}, rows: unheld('kinematics_model arm_kinematics', 'articulated_system arm_system', 'joint shoulder') },
  { name: 'kmz-crate', params: { from: 'kmz', to: 'glb' }, inputs: { file: at('crate.kmz') }, expect: {} },
  { name: '3mf-cube', params: { from: '3mf', to: 'glb' }, inputs: { file: at('cube.3mf') }, expect: {}, rows: unheld('print setting Metadata/print_profile.config') },
  { name: 'ldr-stack', params: { from: 'ldr', to: 'glb', parts: sha('convert/parts.zip') }, inputs: { file: at('stack.ldr'), library: [at('parts.zip')] }, expect: {} },
  { name: '3ds-bracket', params: { from: '3ds', to: 'glb' }, inputs: { file: at('bracket.3ds') }, expect: {} },
  { name: 'amf-block', params: { from: 'amf', to: 'glb' }, inputs: { file: at('block.amf') }, expect: {} },
  { name: 'wrl-panel', params: { from: 'wrl', to: 'glb' }, inputs: { file: at('panel.wrl') }, expect: {} },
  { name: 'md2-blob', params: { from: 'md2', to: 'glb' }, inputs: { file: at('blob.md2') }, expect: {} },
  { name: 'lwo3-panel', params: { from: 'lwo', to: 'glb' }, inputs: { file: at('panel-lwo3.lwo') }, expect: {} },
];

interface Imported { file?: string; report?: string; log?: string; failed?: string; expect?: { dropped?: number } }
function imports(spec: Spec & { imports?: Imported[] }): string[] {
  if (Array.isArray(spec.imports)) {
    if (!spec.imports.length) return ['asset.import: the check names no file to import'];
    return spec.imports.flatMap((i) => (i.failed ? [i.failed] : importHolds(bytes(i.file), bytes(i.report), bytes(i.log), i.expect)));
  }
  if (!spec.outputs?.report) return ['asset.import: no import ran, so nothing was parsed'];
  return importHolds(bytes(spec.job?.inputs?.file), bytes(spec.outputs.report), bytes(spec.outputs.log));
}

async function outsideJobs(deep: any): Promise<void> {
  const outputs = (s: Spec): Record<string, Buffer> => Object.fromEntries(Object.entries(s.outputs ?? {}).map(([n, v]) => [n, bytes(v)]));
  const source = (s: Spec) => ({ file: bytes(s.job?.inputs?.file), side: files(s.job?.inputs?.side), onto: files(s.job?.inputs?.onto), library: files(s.job?.inputs?.library) });
  await deep.registerCheck('convert.side', meshCheck('convert.side', (p, s) => sideHolds(p, source(s))));
  await deep.registerCheck('convert.glb', meshCheck('convert.glb', (p, s) => [...convertHolds(p, source(s), outputs(s)), ...contentsHold(p, source(s), outputs(s))]));
  await deep.registerCheck('convert.units', meshCheck('convert.units', (p, s) => unitsHold(p, outputs(s))));
  await deep.registerCheck('preview.video', meshCheck('preview.video', (p, s) => videoHolds(p, bytes(s.outputs?.video))));
  await deep.registerCheck('bake.occlusion.map', meshCheck('bake.occlusion.map', (p, s) => occlusionHolds(p, bytes(s.outputs?.occlusion))));
  await deep.registerCheck('asset.inventory', meshCheck('asset.inventory', (_p, s) => inventory(bytes(s.job?.inputs?.file), bytes(s.outputs?.report))));
  await deep.registerCheck('asset.import', async (spec: Spec & { imports?: Imported[] }) => {
    let found: string[];
    try { found = imports(spec); } catch (e) { found = [`asset.import: the check can't read the import: ${e instanceof Error ? e.message : String(e)}`]; }
    return { ...verdict('asset.import', found), testsRun: Math.max(1, spec.imports?.length ?? 1) };
  });
  const runner = { key: ['tool', 'params', 'inputs'], qualification: { fixtures: [] }, runner: true };
  await deep.registerJob('convert', {
    ...runner, qualification: { fixtures: CONVERT_FIXTURES },
    schema: { params: CONVERT, inputs: { file: FILE, side: { ...FILE, many: true }, onto: { ...GLB, many: true }, library: { ...FILE, many: true } } },
    outputs: { mesh: GLB, fbx: FILE, receipt: JSON_FILE }, input_checks: ['convert.side'], output_checks: ['convert.glb', 'convert.units'],
  });
  await deep.registerJob('preview', { ...runner, schema: { params: PREVIEW, inputs: { scene: GLB } }, outputs: { video: { media: 'video/mp4' }, receipt: JSON_FILE }, output_checks: ['preview.video'] });
  await deep.registerJob('bake.occlusion', { ...runner, schema: { params: OCCLUSION, inputs: { mesh: GLB } }, outputs: { occlusion: { media: 'image/png' }, receipt: JSON_FILE }, output_checks: ['bake.occlusion.map'] });
  await deep.registerJob('import.headless', { ...runner, schema: { params: object({}, []), inputs: { file: GLB } }, outputs: { report: JSON_FILE, log: { media: 'text/plain' } }, output_checks: ['asset.import'] });
}

const ERODE = object({
  fluvial: { 'x-opaque': 'the fluvial stage {k, m = 0.5, uplift = 0, dt, steps, tolerance}, or none to skip it; the tool refuses a wrong field by name' },
  thermal: { 'x-opaque': 'the thermal stage {talus = 35, rate = 0.5, steps, tolerance}, or none to skip it; the tool refuses a wrong field by name' },
  droplets: { 'x-opaque': 'the droplet stage {count ≤ 4,000,000, seed, capacity = 4, erode = 0.3, deposit = 0.3, evaporate = 0.01, radius = 3}, or none to skip it; the tool refuses a wrong field by name' },
  outlets: { 'x-opaque': 'edges, the default, or a list of [column, row] outlet cells' },
  order: { type: 'array', items: { type: 'string', enum: ['fluvial', 'thermal', 'droplets'] }, default: ['fluvial', 'thermal', 'droplets'] },
  range: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
  spacing: { type: 'number', exclusiveMinimum: 0 },
}, []);
const RIDGE = { kind: 'plate@1', params: { terrain: { height: '20 - 0.5 * (abs(position.x) + abs(position.z)) + 2 * abs(position.x / 4 - floor(position.x / 4) - 0.5)', size: [16, 16], spacing: 1 } } };
const GREY16 = { media: 'image/png' };

async function erodeJob(deep: any): Promise<void> {
  const from = (s: Spec) => bytes(s.job?.inputs?.from);
  await deep.registerCheck('erode.volume', meshCheck('erode.volume', (p, s) => volumeHolds(p, from(s), bytes(s.outputs?.['height.f64']))), { outputs: ['height.f64'] });
  await deep.registerCheck('erode.drainage', meshCheck('erode.drainage', (p, s) => drainageHolds(p, from(s), bytes(s.outputs?.drainage))), { outputs: ['drainage'] });
  await deep.registerJob('erode', {
    schema: { params: ERODE, inputs: { from: {} } },
    outputs: { height: GREY16, flow: GREY16, deposit: GREY16, receipt: JSON_FILE, 'height.f64': { media: 'application/octet-stream' }, drainage: JSON_FILE },
    key: ['tool', 'params', 'inputs'],
    output_checks: ['erode.volume', 'erode.drainage'],
    qualification: { fixtures: [{
      name: 'ridge-16',
      params: { fluvial: { k: 1e-4, dt: 1000, uplift: 0.0005, steps: 4 }, thermal: { steps: 4 }, droplets: { count: 64, seed: 969 } },
      inputs: { from: JSON.stringify(RIDGE) },
      expect: { receipt: expected('ridge-16.erode.json') },
    }] },
  });
  await deep.registerJobTool('erode', { tool: 'deep-erode@1.0.0', params: ERODE, run: { dir: 'erode', entry: 'run-erode.mjs' }, qualification: { same_bytes: true, triples: ['arm64-darwin', 'x64-linux'] } });
}

const HYDRO = object({
  threshold: { type: 'number', exclusiveMinimum: 0 },
  width: object({ a: { type: 'number', exclusiveMinimum: 0, default: 2 }, b: { type: 'number', minimum: 0, default: 0.5 } }, []),
  freeboard: { type: 'number', exclusiveMinimum: 0 },
  range: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
  spacing: { type: 'number', exclusiveMinimum: 0 },
}, ['threshold', 'freeboard']);
const BASIN = { kind: 'plate@1', params: { terrain: { height: '0.02 * position.x + 10 - max(0, 3 - 0.1 * sqrt((position.x - 20) * (position.x - 20) + position.z * position.z))', size: [120, 80], spacing: 2 } } };

async function hydroJob(deep: any): Promise<void> {
  await deep.registerCheck('hydro.descent', meshCheck('hydro.descent', (_p, s) => descends(bytes(s.outputs?.rivers))), { outputs: ['rivers'] });
  await deep.registerCheck('hydro.ground', meshCheck('hydro.ground', (p, s) => grounded(p, bytes(s.job?.inputs?.heights), bytes(s.outputs?.['bed.f64']), bytes(s.outputs?.rivers), bytes(s.outputs?.surface))), { outputs: ['bed.f64', 'rivers', 'surface'] });
  await deep.registerJob('hydro', {
    schema: { params: HYDRO, inputs: { heights: {} } },
    outputs: { surface: { media: 'model/gltf-binary' }, bed: GREY16, 'bed.f64': { media: 'application/octet-stream' }, rivers: JSON_FILE, lakes: JSON_FILE, receipt: JSON_FILE },
    key: ['tool', 'params', 'inputs'],
    output_checks: ['hydro.descent', 'hydro.ground'],
    qualification: { fixtures: [{ name: 'basin-120', params: { threshold: 0.001, freeboard: 1 }, inputs: { heights: JSON.stringify(BASIN) }, expect: { lakes: expected('basin-120.hydro.json') } }] },
  });
  await deep.registerJobTool('hydro', { tool: 'deep-hydro@1.0.0', params: HYDRO, run: { dir: 'erode', entry: 'run-hydro.mjs' }, qualification: { same_bytes: true, triples: ['arm64-darwin', 'x64-linux'] } });
}

const pixelPack: { cells: number[]; rules: Record<string, number[]> } = JSON.parse(readFileSync(new URL('./pixel/pixel.json', import.meta.url), 'utf8'));
const PALETTE = { oneOf: [{ type: 'string', minLength: 1 }, { type: 'array', items: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, minItems: 1, maxItems: 32 }] };
const U64 = { oneOf: [{ type: 'integer', minimum: 0 }, { type: 'string', pattern: '^[0-9]{1,20}$' }] };
const CLASS = { type: 'string', pattern: '^[a-z][a-z0-9_]*$' };
const ATLAS = object({
  inputs: { type: 'object', propertyNames: { pattern: '^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$' }, additionalProperties: SHA },
  cell: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 4096 }, minItems: 2, maxItems: 2 },
  padding: { type: 'integer', minimum: 0, maximum: 64, default: 1 },
  size: { type: 'integer', minimum: 1, maximum: 4096 },
  keep: SHA,
}, ['inputs', 'cell', 'size']);
const TRANSITIONS = object({
  bases: { type: 'object', propertyNames: { pattern: CLASS.pattern }, additionalProperties: SHA },
  pairs: { type: 'array', minItems: 1, items: { type: 'array', items: CLASS, minItems: 2, maxItems: 2 } },
  rules: { enum: Object.keys(pixelPack.rules) },
  mask: { enum: ['straight', 'ragged'], default: 'ragged' },
  seed: U64,
  palette: PALETTE,
}, ['bases', 'pairs', 'rules', 'seed', 'palette']);
const SPRITE = object({
  kind: { enum: ['creature', 'item', 'tile', 'hero'] },
  cell: { type: 'integer', enum: pixelPack.cells },
  palette: PALETTE,
  frames: { type: 'integer', minimum: 1, maximum: 255, default: 1 },
  seed: U64,
}, ['kind', 'cell', 'palette', 'seed']);
const ROWS = object({
  palette: PALETTE,
  cell: { type: 'array', items: { type: 'integer', minimum: 1 }, minItems: 2, maxItems: 2 },
  legend: { type: 'object', propertyNames: { pattern: '^[ -~]$' }, additionalProperties: { oneOf: [{ type: 'integer', minimum: 0, maximum: 255 }, { type: 'string', enum: ['none'] }] } },
  frames: { type: 'array', minItems: 1, items: { type: 'array', items: { type: 'string' } } },
  ground: { oneOf: [{ type: 'string', enum: ['all', 'none'] }, { type: 'array', items: { type: 'integer', minimum: 1, maximum: 65535 } }] },
}, ['palette', 'cell', 'legend', 'frames']);
const KEY_ROWS = { palette: 'dawn16', cell: [8, 8], legend: { '.': 'none', o: 9, '#': 1 }, frames: [['..ooo...', '.o...o..', '.o...o..', '..ooo...', '...o....', '...oo...', '...o....', '...oo#..']] };
const PNG = { media: 'image/png' };
const PALETTES = { palette: { ...JSON_FILE, many: true } };
const isPng = (b: Buffer): boolean => b.subarray(1, 4).toString('latin1') === 'PNG';
const jsonOf = (v: unknown): any => JSON.parse(bytes(v).toString('utf8'));

function pixelAssets(s: Spec): { name: string; bytes: Buffer; frame?: number }[] {
  const frame = (n: string): number | undefined => (/^frame\.\d+$/.test(n) ? Number(n.slice(6)) + 1 : undefined);
  const pngs = Object.entries(s.outputs ?? {}).map(([name, v]) => ({ name, bytes: bytes(v), frame: frame(name) })).filter((a) => isPng(a.bytes));
  return (pngs.some((a) => a.frame !== undefined) ? pngs.filter((a) => a.frame !== undefined) : pngs)
    .sort((a, b) => (a.frame ?? Infinity) - (b.frame ?? Infinity) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(({ frame: f, ...a }) => (f === undefined ? a : { ...a, frame: f }));
}

function basesOf(p: Record<string, unknown>, s: Spec): Record<string, Buffer> {
  const bySha = new Map(all(s.job?.inputs?.bases).map((b) => [createHash('sha256').update(b).digest('hex'), b]));
  return Object.fromEntries(Object.entries(p.bases as Record<string, string>).map(([c, h]) => [c, bySha.get(h) ?? Buffer.alloc(0)]));
}

function seamsOf(p: Record<string, unknown>, s: Spec): Seams {
  if (typeof p.atlas === 'string') {
    const tiles = atlasTiles(bytes(s.job?.inputs?.atlas), jsonOf(s.job?.inputs?.index), { cell: p.cell as [number, number], padding: Number(p.padding ?? 1) });
    return seamsHold(tiles, { bases: p.bases as string[], wrap: p.wrap ?? 'both', pairs: (p.pairs ?? []) as string[][], rules: p.rules });
  }
  const bases = basesOf(p, s);
  const rows = s.outputs?.tiles ? jsonOf(s.outputs.tiles) as { name: string }[] : [];
  const tiles: Record<string, Tile> = { ...bases, ...Object.fromEntries(rows.map((r) => [r.name, bytes(s.outputs?.[`tile.${r.name}`])])) };
  return seamsHold(tiles, { bases: Object.keys(bases), wrap: 'both', pairs: p.pairs as string[][], rules: p.rules });
}

async function stored(deep: any, images: Record<string, Buffer>): Promise<void> {
  if (!Object.keys(images).length) return;
  const dir = mkdtempSync(join(fileURLToPath(new URL('.', import.meta.url)), '.seams-'));
  try {
    for (const [hash, png] of Object.entries(images)) {
      writeFileSync(join(dir, `${hash}.png`), png);
      await deep.evidence.put(join(dir, `${hash}.png`));
    }
  } catch {
    return;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function seamsCheck(deep: any) {
  return async (spec: Spec) => {
    let held: Seams;
    try {
      if (!spec?.job?.params) throw Error('the job\'s params are missing');
      held = seamsOf(spec.job.params, spec);
    } catch (e) {
      held = { failures: [`tiles.seams: the check can't read the job: ${e instanceof Error ? e.message : String(e)}`], notices: [], readings: {}, evidence: {} };
    }
    await stored(deep, held.evidence);
    return { ...verdict('tiles.seams', held.failures, held.readings), evidence: Object.keys(held.evidence), readout: held.notices };
  };
}

interface Cast { sprites?: Record<string, string>; reference?: string; heights?: Record<string, number | [number, number]>; tolerance?: number; images?: Record<string, string> }
function castCheck(deep: any) {
  return async (spec: Cast) => {
    let held: ReturnType<typeof castHolds>;
    try {
      const sprites = Object.fromEntries(Object.entries(spec?.sprites ?? {}).map(([n, sha]) => [n, Buffer.from(String(spec.images?.[sha] ?? ''), 'base64')]));
      held = castHolds(sprites, { reference: String(spec.reference), heights: spec.heights ?? {}, tolerance: spec.tolerance ?? 0.02 });
    } catch (e) {
      held = { failures: [`sprite.cast_height: the check can't read its input: ${e instanceof Error ? e.message : String(e)}`], cast: {} };
    }
    const readings = Object.fromEntries(Object.entries(held.cast).flatMap(([n, c]) => [[`${n}.height`, c.height], [`${n}.feet.x0`, c.feet[0]], [`${n}.feet.x1`, c.feet[1]], [`${n}.anchor.x`, c.anchor[0]], [`${n}.anchor.y`, c.anchor[1]]]));
    const pictures = held.picture ? { [createHash('sha256').update(held.picture).digest('hex')]: Buffer.from(held.picture) } : {};
    await stored(deep, pictures);
    return { ...verdict('sprite.cast', held.failures, readings), evidence: Object.keys(pictures) };
  };
}

async function pixelJobs(deep: any): Promise<void> {
  await deep.registerCheck('pixel.grid', meshCheck('pixel.grid', (p, s) => {
    const grid = (p.pixel ?? p) as { palette: unknown; cell: number };
    return gridHolds(pixelAssets(s), grid.palette, grid.cell, all(s.job?.inputs?.palette ?? []));
  }));
  await deep.registerCheck('sprite.frames', meshCheck('sprite.frames', (p, s) => framesHold(bytes(s.outputs?.sprite), p.palette, { loop: Number(p.frames ?? 1) > 1, palettes: all(s.job?.inputs?.palette ?? []), ground: s.outputs?.clip ? jsonOf(s.outputs.clip).ground : undefined, blink_max: 1 })));
  await deep.registerCheck('sprite.cast', castCheck(deep));
  await deep.registerCheck('tiles.coverage', meshCheck('tiles.coverage', (p, s) => coverageHolds(jsonOf(s.outputs?.tiles), p.rules, p.pairs as string[][])));
  await deep.registerCheck('tiles.seams', seamsCheck(deep));
  await deep.registerCheck('tiles.transitions.edges', meshCheck('tiles.transitions.edges', (p, s) => {
    const rows = jsonOf(s.outputs?.tiles) as { name: string }[];
    return edgesHold(basesOf(p, s), Object.fromEntries(rows.map((r) => [r.name, bytes(s.outputs?.[`tile.${r.name}`])])), rows);
  }));
  await deep.registerCheck('atlas.pack.padding', meshCheck('atlas.pack.padding', (p, s) => paddingHolds(bytes(s.outputs?.atlas), jsonOf(s.outputs?.index), { cell: p.cell, padding: p.padding ?? 1, size: p.size })));
  const kinds = [
    { kind: 'atlas.pack', tool: 'deep-atlas@1.1.0', entry: 'run-atlas.mjs', triples: ['arm64-darwin', 'arm64-linux', 'x64-linux'], params: ATLAS, inputs: { tiles: { ...PNG, many: true }, keep: { ...JSON_FILE, many: true } }, outputs: { atlas: PNG, index: JSON_FILE }, checks: ['atlas.pack.padding'],
      fixtures: [{ name: 'two-tiles', params: { inputs: { sea: sha('pixel/sea.png'), land: sha('pixel/land.png') }, cell: [8, 8], size: 32 }, inputs: { tiles: [fixture('pixel/sea.png'), fixture('pixel/land.png')] }, expect: { index: expected('pixel/two-tiles.index.json') } }] },
    { kind: 'tiles.transitions', tool: 'deep-transitions@1.0.0', entry: 'run-transitions.mjs', params: TRANSITIONS, inputs: { bases: { ...PNG, many: true }, ...PALETTES }, outputs: { 'tile.*': PNG, tiles: JSON_FILE }, checks: ['tiles.coverage', 'tiles.transitions.edges', ...(process.env.DEEP_2374_PLANT === 'transitions_skip_seams' ? [] : ['tiles.seams'])],
      fixtures: [{ name: 'sea-land-hex', params: { bases: { sea: sha('pixel/sea.png'), land: sha('pixel/land.png') }, pairs: [['sea', 'land']], rules: 'edges_6', seed: 195, palette: 'dawn16' }, inputs: { bases: [fixture('pixel/sea.png'), fixture('pixel/land.png')] }, expect: { tiles: expected('pixel/sea-land-hex.tiles.json') } }] },
    { kind: 'sprite.procedural', tool: 'deep-sprite@1.0.0', entry: 'run-procedural.mjs', params: SPRITE, inputs: PALETTES, outputs: { sprite: PNG, clip: JSON_FILE }, checks: ['pixel.grid', 'sprite.frames'],
      fixtures: [{ name: 'seed-195', params: { kind: 'hero', cell: 16, palette: 'dawn16', frames: 4, seed: 195 }, inputs: {}, expect: { sprite: fixture('pixel/seed-195.png') } }] },
    { kind: 'sprite.rows', tool: 'deep-rows@1.0.0', entry: 'run-rows.mjs', params: ROWS, inputs: PALETTES, outputs: { 'frame.*': PNG, clip: JSON_FILE }, checks: ['pixel.grid'],
      fixtures: [{ name: 'key', params: KEY_ROWS, inputs: {}, expect: { 'frame.0': fixture('pixel/rows-key.png') } }] },
  ];
  for (const k of kinds) {
    await deep.registerJob(k.kind, { schema: { params: k.params, inputs: k.inputs }, outputs: k.outputs, key: ['tool', 'params', 'inputs'], output_checks: k.checks, qualification: { fixtures: k.fixtures } });
    await deep.registerJobTool(k.kind, { tool: k.tool, params: k.params, run: { dir: 'pixel', entry: k.entry }, qualification: { same_bytes: true, triples: 'triples' in k ? k.triples : ['arm64-darwin', 'x64-linux'] } });
  }
}

export default async function (deep: any): Promise<void> {
  await deep.registerCheck('material.plausible', async (spec: unknown) => {
    let judged: ReturnType<typeof plausibleHolds>;
    try { judged = plausibleHolds(spec); } catch (e) { judged = { found: [`material.plausible: the check can't read the material: ${e instanceof Error ? e.message : String(e)}`], readings: {}, stylized: [] }; }
    const evidence = judged.stylized.length ? [`pbr: stylized, so these are readings for the look's items and fail none: ${judged.stylized.join('; ')}`.slice(0, 8000)] : [];
    return { ...verdict('material.plausible', judged.found, judged.readings), evidence };
  });
  await deep.registerCheck('data.derived', async (spec: Spec) => {
    let found: string[];
    try {
      const inputs = spec?.job?.inputs ?? {};
      const meta = JSON.parse(bytes(inputs['#tables']).toString('utf8') || 'null') as Record<string, { key: string }> | null;
      if (!meta || !spec?.job?.params) throw Error('the job\'s params and input tables are missing');
      const tables = Object.fromEntries(Object.entries(meta).map(([n, m]) => [n, { bytes: bytes(inputs[n]), key: m.key }]));
      const out = Object.fromEntries(['table', 'lineage', 'receipt'].map((n) => [n, bytes(spec.outputs?.[n])]));
      found = recount(spec.job.params, tables, out);
    } catch (e) {
      found = [`data.derived: the recount can't read the job: ${e instanceof Error ? e.message : String(e)}`];
    }
    return {
      outcome: found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null,
      failures: found.map((message) => ({ test: 'data.derived', file: 'check/recount.mjs', line: 1, stack: null, assertion: true, message })),
    };
  });
  await deep.registerJob('table.derive', {
    schema: { params: PARAMS, inputs: {}, tables: 'inputs' },
    outputs: OUTPUTS,
    key: ['tool', 'params', 'inputs'],
    output_checks: ['data.derived'],
    delta: { table: 'changed_rows' },
    qualification: {
      fixtures: [{
        name: 'sites-by-region',
        params: FIXTURE_PARAMS,
        inputs: { sites: FIXTURE_TABLE, '#tables': FIXTURE_META },
        expect: {
          table: 'region,staff,hours,sites,per,place\nnorth,7,42.5,2,7.5,1\nsouth,2,8,1,4,2\n',
          lineage: `${FIXTURE_LINEAGE}\n`,
          receipt: '{"rows_in":3,"rows_out":2,"dropped":0,"skipped":{},"nonfinite":{}}\n',
        },
      }],
    },
  });
  await deep.registerJobTool('table.derive', {
    tool: 'table-derive@1.0.0',
    params: PARAMS,
    run: { dir: 'tool', entry: 'run.mjs' },
    qualification: { same_bytes: true },
  });
  await meshJobs(deep);
  await modelingJobs(deep);
  await cadJob(deep);
  await outsideJobs(deep);
  await erodeJob(deep);
  await hydroJob(deep);
  await pixelJobs(deep);
}
