import { readFileSync } from 'node:fs';
import { checkAtlas } from './check/atlas.mjs';
import { judge } from './check/game.mjs';

const CLASSES = JSON.parse(readFileSync(new URL('./tool/classes.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const GLB = { media: 'model/gltf-binary' };
const JSON_OUT = { media: 'application/json' };
const RECIPE = {
  type: 'object',
  properties: {
    class: { enum: ['prop', 'character'] },
    prompt: { type: 'string' },
    images: { type: 'array', items: { type: 'string', pattern: '^[0-9a-f]{64}$' } },
    height: { type: 'number', minimum: 0.001 },
    budget: { enum: Object.keys(CLASSES) },
    override: { type: 'object' },
    style: { enum: ['realistic', 'heroic', 'stylized'], default: 'realistic' },
    pivot: { enum: ['floor', 'grip', 'hinge', 'wall'], default: 'floor' },
    forward: { enum: ['+z', '-z', '+x', '-x'], default: '+z' },
    bake: { enum: ['atlas'] },
    unwrap: { type: 'object', properties: { texel_density: { type: 'number', minimum: 0.000001 }, resolution: { type: 'integer', minimum: 1, maximum: 65536 }, padding: { type: 'number', minimum: 0 } }, additionalProperties: false },
  },
  required: ['class', 'prompt', 'height', 'budget'],
  additionalProperties: false,
};
const ATLAS = { type: 'object', properties: { size: { type: 'integer', minimum: 1, maximum: 8192 } }, required: ['size'], additionalProperties: false };
const fixture = (name: string) => ({ base64: readFileSync(new URL(`./fixtures/${name}`, import.meta.url)).toString('base64') });
const expected = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, unknown>; inputs?: Record<string, string | string[]>; plant?: string; chain?: Record<string, unknown>[] } }
type Judged = { found: string[]; readings?: Record<string, number> };
const bytes = (v: unknown): Buffer => Buffer.from(String(Array.isArray(v) ? v[0] ?? '' : v ?? ''), 'base64');

function check(name: string, file: string, run: (spec: Spec) => Judged) {
  return async (spec: Spec) => {
    let judged: Judged;
    try {
      if (!spec?.job?.params) throw Error('the job\'s params are missing');
      judged = run(spec);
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
  await deep.registerCheck('asset.game', check('asset.game', 'check/game.mjs', (spec) => judge(spec)));
  await deep.registerCheck('atlas.texels', check('atlas.texels', 'check/atlas.mjs', (spec) => ({ found: checkAtlas(bytes(spec.job?.inputs?.mesh), bytes(spec.outputs?.mesh), [spec.job?.inputs?.source ?? []].flat().length ? bytes(spec.job?.inputs?.source) : null) })));
  await deep.registerJob('asset.game', {
    schema: { params: RECIPE, inputs: { mesh: { ...GLB, many: true }, rigged: { ...GLB, many: true }, lod0: GLB, lods: GLB } },
    outputs: { asset: GLB, set: JSON_OUT },
    key: ['tool', 'params', 'inputs'],
    output_checks: ['asset.game'],
    expand: true,
    qualification: { fixtures: [{ name: 'block', params: { class: 'prop', prompt: 'a block', height: 1, budget: 'small_prop' }, inputs: { mesh: [fixture('block.glb')], lod0: fixture('block.glb'), lods: fixture('block-lods.glb') }, expect: { set: expected('block.set.json') } }] },
  });
  await deep.registerJobTool('asset.game', { tool: 'asset-game@1.0.0', params: RECIPE, run: { dir: 'tool', entry: 'asset.mjs' }, qualification: { same_bytes: true } });
  await deep.registerJob('atlas', {
    schema: { params: ATLAS, inputs: { mesh: GLB, source: { ...GLB, many: true } } },
    outputs: { mesh: GLB, receipt: JSON_OUT },
    key: ['tool', 'params', 'inputs'],
    output_checks: ['atlas.texels'],
    qualification: { fixtures: [{ name: 'two-faces', params: { size: 8 }, inputs: { mesh: fixture('two-faces.glb') }, expect: { receipt: expected('two-faces.receipt.json') } }] },
  });
  await deep.registerJobTool('atlas', { tool: 'game-atlas@1.0.0', params: ATLAS, run: { dir: 'tool', entry: 'atlas.mjs' }, qualification: { same_bytes: true } });
}
