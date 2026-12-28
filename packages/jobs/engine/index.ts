import { readFileSync } from 'node:fs';
import { plain } from './check/decode.mjs';
import { checkCompressed, checkFrames, checkLevels, texturesHeld } from './check/mesh.mjs';
import { held } from './check/shading.mjs';
import { checkSkin } from './check/skin.mjs';
import { checkTangents } from './check/tangents.mjs';
import { checkColor, checkDecode, checkGltf, checkPacked } from './check/textures.mjs';

const MESH = { media: 'model/gltf-binary' };
const PNG = { media: 'image/png', many: true };
const JSON_OUT = { media: 'application/json' };
const MAP_NAMES = ['base_color', 'normal', 'metallic', 'roughness', 'occlusion', 'emission'];
const TEXTURES = ['base_color', 'emission', 'normal', 'orm'];
const channel = { oneOf: [{ type: 'string', enum: MAP_NAMES }, { type: 'number', minimum: 0, maximum: 1 }] };
const channels = (names: string[]) => ({ type: ['object', 'null'], properties: Object.fromEntries(names.map((n) => [n, channel])), required: names, additionalProperties: false });

const SIMPLIFY = {
  type: 'object',
  properties: {
    levels: {
      oneOf: [
        { type: 'string', enum: ['auto'] },
        { type: 'array', minItems: 1, items: { type: 'object', properties: { ratio: { type: 'number', minimum: 0.000001, maximum: 1 }, max_triangles: { type: ["integer", "null"], minimum: 1 } }, additionalProperties: false } },
      ],
      default: 'auto',
    },
    auto: {
      type: 'object',
      properties: { growth: { type: "number", minimum: 1.000001 }, min_gain: { type: 'number', minimum: 0, maximum: 1 }, max_error: { type: 'number', minimum: 0 } },
      required: ['growth', 'min_gain', 'max_error'], additionalProperties: false,
      default: { growth: 2, min_gain: 0.25, max_error: 0.05 },
    },
    error: { type: 'number', minimum: 0, default: 0.01 },
    lock_border: { type: 'boolean', default: false },
    keep: { type: 'array', items: { type: 'string' }, default: [] },
    weld: { type: 'boolean', default: false },
    skin: { type: 'string', enum: ['aware', 'ignore'], default: 'aware' },
    posed: {
      type: 'object',
      properties: { bend: { type: 'number', minimum: 0, maximum: 180, default: 90 }, samples: { type: 'integer', minimum: 1, default: 20000 } },
      additionalProperties: false,
      default: { bend: 90, samples: 20000 },
    },
  },
  additionalProperties: false,
};
const TANGENTS = { type: 'object', properties: { uv: { type: 'string', enum: ['uv0', 'uv1'], default: 'uv0' } }, additionalProperties: false };
const PACK = {
  type: 'object',
  properties: {
    orm: { ...channels(['r', 'g', 'b']), default: { r: 'occlusion', g: 'roughness', b: 'metallic' } },
    mask_map: { ...channels(['r', 'g', 'b', 'a']), default: null },
    separate: { type: 'array', items: { type: 'string', enum: MAP_NAMES }, default: [] },
  },
  additionalProperties: false,
};
const ENCODE = {
  type: 'object',
  properties: {
    ...Object.fromEntries(TEXTURES.map((m) => [m, { type: 'string', enum: ['uastc', 'etc1s', 'png'], default: 'uastc' }])),
    mips: { type: 'boolean', default: true },
    max_size: { type: ['integer', 'null'], minimum: 1, default: null },
    zstd: { type: 'integer', minimum: 0, maximum: 22, default: 18 },
  },
  additionalProperties: false,
};
const COMPRESS = { type: 'object', properties: { mesh: { type: 'string', enum: ['none', 'meshopt', 'draco'], default: 'meshopt' }, quantize: { type: 'boolean', default: false } }, additionalProperties: false };
const GLTFPACK = { type: 'object', properties: { mesh: { type: 'string', enum: ['none', 'meshopt'] }, quantize: { type: 'boolean' } }, additionalProperties: false };
const HEIGHTS = { type: 'object', properties: { source: { type: 'string', enum: ['heightmap'] }, range: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, spacing: { type: 'number', exclusiveMinimum: 0 } }, required: ['source', 'range', 'spacing'], additionalProperties: false };
const DRACO = { type: 'object', properties: { mesh: { type: 'string', enum: ['draco'] }, quantize: { const: false } }, additionalProperties: false };

const fixture = (name: string) => ({ base64: readFileSync(new URL(`./fixtures/${name}`, import.meta.url)).toString('base64') });
const expected = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, unknown>; inputs?: Record<string, string | string[]>; plant?: string } }
type Judged = string[] | { found: string[]; readings: Record<string, number> };
type Found = Judged | Promise<Judged>;
const bytes = (v: unknown): Buffer => Buffer.from(String(Array.isArray(v) ? v[0] ?? '' : v ?? ''), 'base64');
const files = (v: unknown): Buffer[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map((x) => Buffer.from(String(x), 'base64'));
const decoded = (o: Record<string, string> = {}): Record<string, Buffer> => Object.fromEntries(Object.entries(o).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
const lists = (o: Record<string, string | string[]> = {}): Record<string, Buffer[]> => Object.fromEntries(Object.entries(o).map(([n, b]) => [n, files(b)]));

function check(deep: any, name: string, file: string, run: (params: any, spec: Spec) => Found): Promise<void> {
  return deep.registerCheck(name, async (spec: Spec) => {
    let judged: Judged;
    try {
      if (!spec?.job?.params) throw Error('the job\'s params are missing');
      judged = await run(spec.job.params, spec);
    } catch (e) {
      judged = [`${name} can't read the job: ${e instanceof Error ? e.message : String(e)}`];
    }
    const found = Array.isArray(judged) ? judged : judged.found;
    return {
      outcome: found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null, ...(!Array.isArray(judged) && { readings: judged.readings }),
      failures: found.map((message) => ({ test: name, file, line: 1, stack: null, assertion: true, message })),
    };
  });
}

export default async function (deep: any): Promise<void> {
  await check(deep, 'simplify.textures', 'check/mesh.mjs', (_p, s) => texturesHeld('simplify', 'lods', bytes(s.outputs?.lods)));
  await check(deep, 'tangents.textures', 'check/mesh.mjs', (_p, s) => texturesHeld('tangents', 'mesh', bytes(s.outputs?.mesh)));
  await check(deep, 'simplify.shading', 'check/shading.mjs', (_p, s) => held('simplify', [['mesh', bytes(s.job?.inputs?.mesh)]], [['lods', bytes(s.outputs?.lods), true]], s.job?.plant));
  await check(deep, 'compress.shading', 'check/shading.mjs', async (_p, s) => held('compress', [['mesh', await plain(bytes(s.job?.inputs?.mesh))]], [['mesh', await plain(bytes(s.outputs?.mesh))]], s.job?.plant));
  await check(deep, 'simplify.levels', 'check/mesh.mjs', (p, s) => checkLevels(p, bytes(s.job?.inputs?.mesh), decoded(s.outputs)));
  await check(deep, 'simplify.skin', 'check/skin.mjs', (p, s) => checkSkin(p, bytes(s.job?.inputs?.mesh), decoded(s.outputs)));
  await check(deep, 'tangents.frame', 'check/mesh.mjs', (p, s) => checkFrames(p, decoded(s.outputs)));
  await check(deep, 'geometry.tangents', 'check/tangents.mjs', (p, s) => checkTangents(p, decoded(s.outputs)));
  await check(deep, 'pack.channels', 'check/textures.mjs', (p, s) => checkPacked(p, lists(s.job?.inputs), decoded(s.outputs)));
  await check(deep, 'texture.encode.color', 'check/textures.mjs', (p, s) => checkColor(p, lists(s.job?.inputs), decoded(s.outputs)));
  await check(deep, 'texture.encode.gltf', 'check/textures.mjs', (p, s) => checkGltf(p, lists(s.job?.inputs), decoded(s.outputs)));
  await check(deep, 'texture.encode.decode', 'check/textures.mjs', (p, s) => checkDecode(p, lists(s.job?.inputs), decoded(s.outputs)));
  await check(deep, 'compress.mesh', 'check/mesh.mjs', (p, s) => checkCompressed(p, bytes(s.job?.inputs?.mesh), decoded(s.outputs)));

  const kinds = [
    { kind: 'simplify', params: SIMPLIFY, inputs: { mesh: MESH }, outputs: { lods: MESH, receipt: JSON_OUT, collapses: JSON_OUT }, checks: ['simplify.shading', 'simplify.levels', 'simplify.skin', 'simplify.textures'], delta: { lods: 'sampled_distance' }, tools: [{ tool: 'meshoptimizer@1.3.1', dir: 'simplify' }],
      fixtures: [{ name: 'grid', params: { levels: [{ ratio: 0.5 }] }, inputs: { mesh: fixture('grid.glb') }, expect: { receipt: expected('simplify.receipt.json') } }] },
    { kind: 'tangents', params: TANGENTS, inputs: { mesh: MESH }, outputs: { mesh: MESH, receipt: JSON_OUT }, checks: ['geometry.tangents', 'tangents.frame', 'tangents.textures'], delta: { mesh: 'tangent_angle' }, tools: [{ tool: 'mikktspace@1.0.1', dir: 'tangents' }],
      fixtures: [{ name: 'grid', params: {}, inputs: { mesh: fixture('grid.glb') }, expect: { receipt: expected('tangents.receipt.json') } }] },
    { kind: 'pack', params: PACK, inputs: Object.fromEntries(MAP_NAMES.map((m) => [m, PNG])), outputs: { orm: { media: 'image/png' }, mask_map: { media: 'image/png' }, receipt: JSON_OUT }, checks: ['pack.channels'], delta: { orm: 'texel_difference', mask_map: 'texel_difference' }, tools: [{ tool: 'deep-pack@1.0.0', dir: 'pack' }],
      fixtures: [{ name: 'grey', params: { orm: { r: 1, g: 'roughness', b: 'metallic' } }, inputs: { metallic: [fixture('grey.png')], roughness: [fixture('grey.png')] }, expect: { receipt: expected('pack.receipt.json') } }] },
    { kind: 'texture.encode', params: ENCODE, inputs: Object.fromEntries(TEXTURES.map((m) => [m, { ...PNG, reencode: true }])), outputs: { ...Object.fromEntries(TEXTURES.map((m) => [m, { media: 'image/ktx2' }])), receipt: JSON_OUT }, checks: ['texture.encode.color', 'texture.encode.gltf', 'texture.encode.decode'], tools: [{ tool: 'ktx@4.4.2', dir: 'ktx' }],
      fixtures: [{ name: 'grey', params: { mips: false }, inputs: { base_color: [fixture('grey.png')] }, expect: { receipt: expected('ktx.receipt.json') } }] },
    { kind: 'compress', params: COMPRESS, inputs: { mesh: MESH }, outputs: { mesh: MESH, receipt: JSON_OUT }, checks: ['compress.shading', 'compress.mesh'], tools: [{ tool: 'gltfpack@1.3.0', dir: 'gltfpack', params: GLTFPACK }, { tool: 'draco3d@1.5.9', dir: 'draco', params: DRACO }],
      fixtures: [
        { name: 'grid', params: {}, inputs: { mesh: fixture('grid.glb') }, expect: { receipt: expected('compress.receipt.json') } },
        { name: 'grid-draco', params: { mesh: 'draco' }, inputs: { mesh: fixture('grid.glb') }, expect: {} },
      ] },
    { kind: 'chunks.build', params: HEIGHTS, inputs: { heightmap: { media: 'image/png', by_file: true } }, outputs: { tree: JSON_OUT, 'chunk.*': { media: 'application/octet-stream' } }, checks: [], tools: [{ tool: 'deep-chunks@1.0.0', dir: 'chunks', limits: { timeout_s: 3600, out_mb: 4096 } }],
      fixtures: [{ name: 'ramp', params: { source: 'heightmap', range: [0, 100], spacing: 1 }, inputs: { heightmap: fixture('ramp.png') }, expect: { tree: expected('chunks.tree.json') } }] },
  ];
  for (const k of kinds) {
    await deep.registerJob(k.kind, {
      schema: { params: k.params, inputs: k.inputs },
      outputs: k.outputs,
      key: ['tool', 'params', 'inputs'],
      output_checks: k.checks,
      qualification: { fixtures: k.fixtures },
      ...('delta' in k ? { delta: k.delta } : {}),
    });
    for (const t of k.tools) await deep.registerJobTool(k.kind, { tool: t.tool, params: 'params' in t ? t.params : k.params, run: { dir: t.dir, entry: 'run.mjs' }, qualification: { same_bytes: false }, ...('limits' in t ? t.limits : {}) });
  }
}
