import { checkCharts } from './check/charts.mjs';

const PARAMS = {
  type: 'object',
  properties: {
    uv: { enum: ['uv1'] },
    texel_density: { type: 'number', minimum: 0.000001 },
    padding: { type: 'number', minimum: 0, default: 4 },
    resolution: { type: 'integer', minimum: 1, maximum: 65536 },
    rotate_charts: { type: 'boolean', default: true },
    by_material: { type: 'boolean', default: false },
  },
  required: ['uv', 'texel_density', 'resolution'],
  additionalProperties: false,
};
const OUTPUTS = { mesh: { media: 'application/json' }, receipt: { media: 'application/json' } };

const FIXTURE_MESH = JSON.stringify({ positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], faces: [[0, 1, 2], [0, 2, 3]] });
const FIXTURE_PARAMS = { uv: 'uv1', texel_density: 64, resolution: 256 };
const FIXTURE_OUT = JSON.stringify({
  positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], uv1: [[0.0078125, 0.0078125], [0.2578125, 0.0078125], [0.2578125, 0.2578125], [0.0078125, 0.2578125]], source: [0, 1, 2, 3],
  faces: [[0, 1, 2], [0, 2, 3]], items: [{ id: 'mesh', matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
});
const FIXTURE_RECEIPT = JSON.stringify({
  faces_in: 2, faces_out: 2, items: 1, charts: [{ chart: 0, item: 'mesh', faces: [0, 1], density: 64 }], excluded: [],
  resolution: 256, padding: 4, texel_density: 64, extent_px: 66,
});

interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, unknown>; inputs?: Record<string, string | string[]> } }
const bytes = (v: unknown): Buffer => Buffer.from(String(Array.isArray(v) ? v[0] ?? '' : v ?? ''), 'base64');

export default async function (deep: any): Promise<void> {
  await deep.registerCheck('unwrap.charts', async (spec: Spec) => {
    let found: string[];
    try {
      if (!spec?.job?.params) throw Error('the job\'s params are missing');
      found = checkCharts(spec.job.params, bytes(spec.job.inputs?.mesh), { mesh: bytes(spec.outputs?.mesh), receipt: bytes(spec.outputs?.receipt) });
    } catch (e) {
      found = [`unwrap.charts can't read the job: ${e instanceof Error ? e.message : String(e)}`];
    }
    return {
      outcome: found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null,
      failures: found.map((message) => ({ test: 'unwrap.charts', file: 'check/charts.mjs', line: 1, stack: null, assertion: true, message })),
    };
  });
  await deep.registerJob('unwrap', {
    schema: { params: PARAMS, inputs: { mesh: { media: 'application/json' } } },
    outputs: OUTPUTS,
    key: ['tool', 'params', 'inputs'],
    output_checks: ['unwrap.charts'],
    qualification: {
      fixtures: [{ name: 'unit-plane', params: FIXTURE_PARAMS, inputs: { mesh: FIXTURE_MESH }, expect: { mesh: `${FIXTURE_OUT}\n`, receipt: `${FIXTURE_RECEIPT}\n` } }],
    },
  });
  await deep.registerJobTool('unwrap', {
    tool: 'planar-unwrap@1.0.0',
    params: PARAMS,
    run: { dir: 'tool', entry: 'unwrap.mjs' },
    qualification: { same_bytes: true },
  });
  await deep.registerJobTool('unwrap', {
    tool: 'xatlas@1.0.0',
    params: PARAMS,
    run: { dir: 'xatlas', entry: 'unwrap.mjs' },
    qualification: { same_bytes: true },
  });
}
