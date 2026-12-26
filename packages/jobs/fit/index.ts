import { strays } from './check/fit.mjs';
import { THROW, THROW_FIT, THROW_PARAMS } from './fixture.ts';

const NUMBER = { type: 'number' };
const PARAMS = {
  type: 'object',
  properties: {
    params: {
      type: 'array', minItems: 1, maxItems: 4,
      items: { type: 'object', properties: { path: { type: 'string', minLength: 1 }, min: NUMBER, max: NUMBER }, required: ['path', 'min', 'max'], additionalProperties: false },
    },
    targets: {
      type: 'array', minItems: 1, maxItems: 4,
      items: {
        type: 'object',
        properties: { probe: { type: 'object' }, value: NUMBER, tolerance: { type: 'number', exclusiveMinimum: 0 }, weight: { type: 'number', exclusiveMinimum: 0, default: 1 } },
        required: ['probe', 'value', 'tolerance'],
        additionalProperties: false,
      },
    },
    bakes: { type: 'integer', minimum: 1, maximum: 200 },
    seed: { type: 'integer', minimum: 0 },
  },
  required: ['params', 'targets', 'bakes', 'seed'],
  additionalProperties: false,
};

export default async function (deep: any): Promise<void> {
  await deep.registerCheck('fit.patch', async (spec: unknown) => {
    let found: string[];
    try {
      found = strays(spec);
    } catch (e) {
      found = [`fit.patch can't read the job: ${e instanceof Error ? e.message : String(e)}`];
    }
    return {
      outcome: found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null,
      failures: found.map((message) => ({ test: 'fit.patch', file: 'check/fit.mjs', line: 1, stack: null, assertion: true, message })),
    };
  });
  await deep.registerJob('fit.world', {
    schema: { params: PARAMS, inputs: { world: { media: 'application/json' }, files: { media: 'model/gltf-binary', many: true } } },
    outputs: { fit: { media: 'application/json' } },
    key: ['tool', 'params', 'inputs'],
    output_checks: ['fit.patch'],
    qualification: { fixtures: [{ name: 'throw', params: THROW_PARAMS, inputs: { world: THROW }, expect: { fit: THROW_FIT } }] },
  });
  await deep.registerJobTool('fit.world', {
    tool: 'deep-fit@1.1.0',
    params: PARAMS,
    run: { dir: 'tool', entry: 'fit.mjs' },
    qualification: { same_bytes: true },
  });
}
