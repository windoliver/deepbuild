import { CORRIDOR, CORRIDOR_PLAY, CORRIDOR_POLICY } from './fixture.ts';

const PARAMS = {
  type: 'object',
  properties: { play: { type: 'object' }, reward: { type: 'string', minLength: 1 }, steps: { type: 'integer', minimum: 1 }, seed: { type: 'integer', minimum: 0 } },
  required: ['play', 'reward', 'steps', 'seed'],
  additionalProperties: false,
};

export default async function (deep: any): Promise<void> {
  await deep.registerJob('train', {
    schema: { params: PARAMS, inputs: { piece: { media: 'application/json' } } },
    outputs: { policy: { media: 'application/json' }, report: { media: 'application/json' } },
    key: ['tool', 'params', 'inputs'],
    output_checks: [],
    qualification: { fixtures: [{ name: 'corridor', params: { play: CORRIDOR_PLAY, reward: 'won', steps: 200, seed: 1 }, inputs: { piece: CORRIDOR }, expect: { policy: CORRIDOR_POLICY } }] },
  });
  await deep.registerJobTool('train', {
    tool: 'deep-train@1.1.0',
    params: PARAMS,
    run: { dir: 'tool', entry: 'train.mjs' },
    qualification: { same_bytes: true },
  });
}
