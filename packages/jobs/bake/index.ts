import { CHECKS } from './check/bake.mjs';

const MAPS = ['base_color', 'normal', 'metallic', 'roughness', 'emission', 'curvature'];
const PARAMS = {
  type: 'object',
  properties: {
    from: { enum: ['document', 'asset'] },
    t: { type: 'number', minimum: 0, default: 0 },
    mode: { enum: ['atlas', 'tile'] },
    maps: { type: 'array', items: { enum: MAPS }, minItems: 1, uniqueItems: true },
    size: { type: 'integer', minimum: 1, maximum: 8192 },
    uv: { enum: ['uv1'] },
    padding: { type: 'integer', minimum: 0, default: 8 },
    normal_space: { enum: ['tangent'], default: 'tangent' },
    normal_convention: { enum: ['+y'], default: '+y' },
    source: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    cage: { type: 'number', exclusiveMinimum: 0 },
    distance: { type: 'number', exclusiveMinimum: 0 },
    tiles: {
      type: 'object',
      properties: {
        materials: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 1 },
        tile: { type: 'number', exclusiveMinimum: 0 },
        periodic: { type: 'boolean' },
      },
      required: ['materials', 'tile', 'periodic'],
      additionalProperties: false,
    },
  },
  required: ['from', 'mode', 'maps', 'size', 'uv'],
  additionalProperties: false,
};
const OUTPUTS = Object.fromEntries([...MAPS.map((m) => [m, { media: 'image/png' }]), ['receipt', { media: 'application/json' }]]);

const FIXTURE_DOCUMENT = JSON.stringify({ items: { m: { id: 'm', kind: 'material@1', name: 'Plain', order: 'a0', params: { roughness: 0.25 } } } });
const FIXTURE_PARAMS = { from: 'document', mode: 'tile', maps: ['roughness'], size: 2, uv: 'uv1', tiles: { materials: ['m'], tile: 1, periodic: false } };
const FIXTURE_RECEIPT = JSON.stringify({ mode: 'tile', size: 2, maps: ['roughness'], evaluated: 4, padded: 0 });

interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, unknown>; inputs?: Record<string, string | string[]> } }

export default async function (deep: any): Promise<void> {
  for (const [name, run] of Object.entries(CHECKS)) {
    await deep.registerCheck(name, async (spec: Spec) => {
      let found: string[];
      try {
        if (!spec?.job?.params) throw Error('the job\'s params are missing');
        found = run(spec);
      } catch (e) {
        found = [`${name} can't read the job: ${e instanceof Error ? e.message : String(e)}`];
      }
      return {
        outcome: found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null,
        failures: found.map((message) => ({ test: name, file: 'check/bake.mjs', line: 1, stack: null, assertion: true, message })),
      };
    });
  }
  await deep.registerJob('bake', {
    schema: { params: PARAMS, inputs: { document: { media: 'application/json', many: true }, mesh: { media: 'model/gltf-binary', many: true }, source: { media: 'model/gltf-binary', many: true } } },
    outputs: OUTPUTS,
    key: ['tool', 'params', 'inputs'],
    output_checks: ['bake.wrap', 'bake.texels', 'bake.padding'],
    qualification: {
      fixtures: [{ name: 'plain-tile', params: FIXTURE_PARAMS, inputs: { document: FIXTURE_DOCUMENT }, expect: { receipt: `${FIXTURE_RECEIPT}\n` } }],
    },
  });
  await deep.registerJobTool('bake', {
    tool: 'deep-bake@1.0.0',
    params: PARAMS,
    run: { dir: 'tool', entry: 'bake.mjs' },
    qualification: { same_bytes: true },
  });
}
