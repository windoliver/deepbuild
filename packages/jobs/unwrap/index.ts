import { readFileSync } from 'node:fs';
import { checkCharts } from './check/charts.mjs';
import { constraintErrors, refusals } from './check/constraints.mjs';
import { held } from './check/shading.mjs';

const PARAMS = {
  type: 'object',
  properties: {
    uv: { enum: ['uv1'] },
    texel_density: { type: 'number', minimum: 0.000001 },
    padding: { type: 'number', minimum: 0, default: 4 },
    resolution: { type: 'integer', minimum: 1, maximum: 65536 },
    rotate_charts: { type: 'boolean', default: true },
    by_material: { type: 'boolean', default: false },
    pins: {
      type: 'array', maxItems: 256,
      items: { type: 'object', properties: { vertex: { type: 'integer', minimum: 0 }, uv: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 } }, required: ['vertex', 'uv'], additionalProperties: false },
    },
    lock: { type: 'array', items: { type: 'integer', minimum: 0 } },
  },
  required: ['uv', 'texel_density', 'resolution'],
  additionalProperties: false,
};
const MESH = { media: 'model/gltf-binary' };
const OUTPUTS = { mesh: MESH, receipt: { media: 'application/json' } };

const FIXTURE_MESH = { base64: readFileSync(new URL('./fixtures/unit-plane.glb', import.meta.url)).toString('base64') };
const FIXTURE_PARAMS = { uv: 'uv1', texel_density: 64, resolution: 256 };
const FIXTURE_RECEIPT = JSON.stringify({
  faces_in: 2, faces_out: 2, items: 1, charts: [{ chart: 0, item: 'mesh', faces: [0, 1], density: 64 }], excluded: [],
  resolution: 256, padding: 4, texel_density: 64, extent_px: 66,
});

interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, unknown>; inputs?: Record<string, string | string[]>; plant?: string } }
const bytes = (v: unknown): Buffer => Buffer.from(String(Array.isArray(v) ? v[0] ?? '' : v ?? ''), 'base64');

type Judged = { found: string[]; readings?: Record<string, number> };
function check(name: string, file: string, judge: (spec: Spec & { job: { params: Record<string, unknown> } }) => Judged) {
  return async (spec: Spec) => {
    let judged: Judged;
    try {
      if (!spec?.job?.params) throw Error('the job\'s params are missing');
      judged = judge(spec as Spec & { job: { params: Record<string, unknown> } });
    } catch (e) {
      judged = { found: [`${name} can't read the job: ${e instanceof Error ? e.message : String(e)}`] };
    }
    return {
      outcome: judged.found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null, ...(judged.readings && { readings: judged.readings }),
      failures: judged.found.map((message) => ({ test: name, file, line: 1, stack: null, assertion: true, message })),
    };
  };
}

export default async function (deep: any): Promise<void> {
  await deep.registerCheck('unwrap.shading', check('unwrap.shading', 'check/shading.mjs', (spec) => held('unwrap', [['mesh', bytes(spec.job.inputs?.mesh)]], [['mesh', bytes(spec.outputs?.mesh)]], spec.job.plant)));
  await deep.registerCheck('unwrap.charts', check('unwrap.charts', 'check/charts.mjs', (spec) => ({
    found: checkCharts(spec.job.params, bytes(spec.job.inputs?.mesh), { mesh: bytes(spec.outputs?.mesh), receipt: bytes(spec.outputs?.receipt) }),
  })));
  await deep.registerCheck('unwrap.refusals', check('unwrap.refusals', 'check/constraints.mjs', (spec) => ({ found: refusals(spec.job.params, bytes(spec.job.inputs?.mesh)) })));
  await deep.registerCheck('unwrap.constraints', check('unwrap.constraints', 'check/constraints.mjs', (spec) => constraintErrors(spec.job.params, bytes(spec.job.inputs?.mesh), { mesh: bytes(spec.outputs?.mesh) })));
  await deep.registerJob('unwrap', {
    schema: { params: PARAMS, inputs: { mesh: MESH } },
    outputs: OUTPUTS,
    key: ['tool', 'params', 'inputs'],
    output_checks: ['unwrap.shading', 'unwrap.constraints', 'unwrap.charts'],
    refusals: ['unwrap.refusals'],
    honoured: ['pins', 'lock'],
    qualification: {
      fixtures: [{ name: 'unit-plane', params: FIXTURE_PARAMS, inputs: { mesh: FIXTURE_MESH }, expect: { receipt: `${FIXTURE_RECEIPT}\n` } }],
    },
  });
  await deep.registerJobTool('unwrap', {
    tool: 'planar-unwrap@1.0.1',
    params: PARAMS,
    run: { dir: 'tool', entry: 'unwrap.mjs' },
    honours: ['pins', 'lock'],
    qualification: { same_bytes: true },
  });
  await deep.registerJobTool('unwrap', {
    tool: 'xatlas@1.1.0',
    params: PARAMS,
    run: { dir: 'xatlas', entry: 'unwrap.mjs' },
    qualification: { same_bytes: true },
  });
}
