import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { bones, coverage, hulls } from './check/mesh.mjs';
import { recount } from './check/recount.mjs';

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

interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, unknown>; inputs?: Record<string, string | string[]> } }
const bytes = (v: unknown): Buffer => Buffer.from(String(Array.isArray(v) ? v[0] ?? '' : v ?? ''), 'base64');

const MESH = { mesh: { media: 'model/gltf-binary' } };
const HUMANOID = ['hips', 'spine', 'chest', 'upper_chest', 'neck', 'head', ...['shoulder', 'upper_arm', 'lower_arm', 'hand', 'upper_leg', 'lower_leg', 'foot', 'toes'].flatMap((b) => [`${b}_l`, `${b}_r`])];
const REQUIRED = ['hips', 'spine', 'head', ...['upper_arm', 'lower_arm', 'hand', 'upper_leg', 'lower_leg', 'foot'].flatMap((b) => [`${b}_l`, `${b}_r`])];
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
  require: { type: 'array', items: { enum: HUMANOID }, uniqueItems: true },
}, ['profiles', 'require']);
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
}, ['capsule', 'climb']);

const fixture = (name: string): { base64: string } => ({ base64: readFileSync(new URL(`./fixtures/${name}`, import.meta.url)).toString('base64') });
const expected = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const sha = (name: string): string => createHash('sha256').update(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))).digest('hex');

function verdict(name: string, found: string[]) {
  return {
    outcome: found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null,
    failures: found.map((message) => ({ test: name, file: 'check/mesh.mjs', line: 1, stack: null, assertion: true, message })),
  };
}
function meshCheck(name: string, judge: (params: Record<string, unknown>, spec: Spec) => string[]) {
  return async (spec: Spec) => {
    let found: string[];
    try {
      if (!spec?.job?.params) throw Error('the job\'s params are missing');
      found = judge(spec.job.params, spec);
    } catch (e) {
      found = [`${name}: the check can't read the job: ${e instanceof Error ? e.message : String(e)}`];
    }
    return verdict(name, found);
  };
}

async function meshJobs(deep: any): Promise<void> {
  await deep.registerCheck('impostor.coverage', meshCheck('impostor.coverage', (p, s) => coverage(p, bytes(s.job?.inputs?.mesh), bytes(s.outputs?.atlas))));
  await deep.registerCheck('convex.hulls', meshCheck('convex.hulls', (p, s) => hulls(p, bytes(s.outputs?.shapes))));
  await deep.registerCheck('bone_map.required', meshCheck('bone_map.required', (p, s) => bones(p, bytes(s.job?.inputs?.mesh), bytes(s.outputs?.bone_map))));
  const kinds = [
    { kind: 'impostor', tool: 'impostor-ring@1.0.0', entry: 'run-impostor.mjs', params: IMPOSTOR, inputs: MESH, outputs: { atlas: { media: 'image/png' }, receipt: { media: 'application/json' } }, checks: ['impostor.coverage'],
      fixtures: [{ name: 'l-shape-4', params: { views: 4, size: 256, maps: ['base_color'] }, inputs: { mesh: fixture('l-shape.glb') }, expect: { receipt: expected('l-shape-4.impostor.json') } }] },
    { kind: 'convex', tool: 'coacd-wasm@1.0.11', entry: 'run-convex.mjs', params: CONVEX, inputs: MESH, outputs: { hulls: { media: 'model/gltf-binary' }, shapes: { media: 'application/json' } }, checks: ['convex.hulls'],
      fixtures: [{ name: 'l-shape', params: { max_hulls: 4, max_points: 32, threshold: 0.05 }, inputs: { mesh: fixture('l-shape.glb') }, expect: { shapes: expected('l-shape.convex.json') } }] },
    { kind: 'bone_map', tool: 'humanoid-map@1.0.0', entry: 'run-bone-map.mjs', params: BONE_MAP, inputs: MESH, outputs: { bone_map: { media: 'application/json' } }, checks: ['bone_map.required'],
      fixtures: [{ name: 'small', params: { profiles: ['humanoid'], require: REQUIRED }, inputs: { mesh: fixture('small.glb') }, expect: { bone_map: expected('small.bone_map.json') } }] },
    { kind: 'retarget', tool: 'deep-retarget@1.0.0', entry: 'run-retarget.mjs', params: RETARGET, inputs: { from: MESH.mesh, to: MESH.mesh, from_map: { media: 'application/json' }, to_map: { media: 'application/json' } },
      outputs: { clip: { media: 'model/gltf-binary' }, receipt: { media: 'application/json' } }, checks: ['animation.loop', 'animation.contacts', 'animation.limits'],
      fixtures: [{
        name: 'walker-to-small',
        params: { from: { asset: sha('walker.glb'), animation: 'walk' }, to: sha('small.glb'), profile: 'humanoid' },
        inputs: { from: fixture('walker.glb'), to: fixture('small.glb'), from_map: expected('walker.bone_map.json'), to_map: expected('small.bone_map.json') },
        expect: { receipt: expected('walker-to-small.retarget.json') },
      }] },
    { kind: 'navigate', tool: 'deep-navigate@1.0.0', dir: 'nav', entry: 'run-navigate.mjs', triples: ['arm64-darwin', 'x64-linux'], params: NAVIGATE, inputs: { from: { media: 'application/json', keep: { bodies: { kind: ['static'] } } } }, outputs: { graph: { media: 'application/octet-stream' }, receipt: { media: 'application/json' } }, checks: [],
      fixtures: ['grid', 'mesh'].map((form) => ({ name: `room-${form}`, params: { form, capsule: { radius: 0.3, height: 1.8 }, climb: 0.35, cell: 0.1 }, inputs: { from: expected('room.world.json') }, expect: { receipt: expected(`room-${form}.navigate.json`) } })) },
  ];
  for (const k of kinds) {
    await deep.registerJob(k.kind, { schema: { params: k.params, inputs: k.inputs }, outputs: k.outputs, key: ['tool', 'params', 'inputs'], output_checks: k.checks, qualification: { fixtures: k.fixtures } });
    await deep.registerJobTool(k.kind, { tool: k.tool, params: k.params, run: { dir: 'dir' in k ? k.dir : 'mesh', entry: k.entry }, qualification: { same_bytes: true, ...('triples' in k ? { triples: k.triples } : {}) } });
  }
}

export default async function (deep: any): Promise<void> {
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
}
