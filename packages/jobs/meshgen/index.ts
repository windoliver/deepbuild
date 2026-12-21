import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { record } from './check/record.mjs';
import { validate } from './check/validate.mjs';
import { lighting } from './check/lighting.mjs';
import { quadRatio } from './check/quad.mjs';
import { weights } from './check/rig.mjs';
import { coverage, edit, seams } from './check/texture.mjs';
import { fringe, palette, reference } from './check/drawing.mjs';
import { KEYS, clash, shares } from './check/key.mjs';
import { facing } from './check/facing.mjs';
import { profile } from './check/clip.mjs';
import { textured } from './check/surface.mjs';

interface Row { kind: string; tool: string; provider?: string; secret?: string }
interface Descriptor {
  provider: string; model: string; forward: string; fill: string;
  license: { name: string; allows: string[] };
  credits: Record<string, number>; credit_usd: number;
  terms: { regions: { excluded: string[]; clause: string } | null; use: { only: string[]; clause: string } | null };
}
const manifest: { job_tools: Row[] } = JSON.parse(readFileSync(new URL('./deepbuild.json', import.meta.url), 'utf8'));
const providers: Record<string, Descriptor> = JSON.parse(readFileSync(new URL('./providers.json', import.meta.url), 'utf8'));
const pixel: { cells: number[]; palettes: Record<string, string[]> } = JSON.parse(readFileSync(new URL('./tool/pixel.json', import.meta.url), 'utf8'));

const SHA = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const COMMON = {
  use: { enum: ['ship', 'research', 'evaluation'], default: 'ship' },
  params: { type: 'object', default: {} },
};
const object = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object', properties: { ...properties, ...COMMON }, required, additionalProperties: false });
const PROMPT = { type: 'string', maxLength: 800 };
const PICTURE = { seed: { type: 'integer', minimum: 0, maximum: 4294967295, default: 0 }, steps: { type: 'integer', minimum: 1, maximum: 200 } };
const IMAGES = { dir: '.', entry: 'tool/images.mjs' };
const TARGETS = {
  type: 'object',
  properties: {
    faces: { type: 'integer', minimum: 1 }, topology: { enum: ['triangle', 'quad'] },
    pose: { enum: ['t_pose', 'a_pose', 'none'] }, height: { type: 'number', exclusiveMinimum: 0 },
  },
  additionalProperties: false,
};
const REGION = {
  type: 'object',
  properties: { faces: { type: 'array', items: { type: 'integer', minimum: 0 }, minItems: 1 }, material: { type: 'string', minLength: 1 } },
  additionalProperties: false,
};
const EDIT = { type: 'object', properties: { of: SHA, region: REGION, padding: { type: 'integer', minimum: 0, maximum: 64, default: 4 } }, required: ['of', 'region'], additionalProperties: false };
const SPRITE_EDIT = {
  type: 'object',
  properties: {
    of: SHA, frame: { type: 'integer', minimum: 0, maximum: 65535, default: 0 }, change: { type: 'string', maxLength: 400 },
    room: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 255 }, minItems: 4, maxItems: 4, default: [0, 0, 0, 0] }, region: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 65535 }, minItems: 4, maxItems: 4 },
  },
  required: ['of', 'change'],
  additionalProperties: false,
};
const MOTION = {
  type: 'object',
  properties: {
    action: { type: 'string', maxLength: 400 }, duration: { type: 'number', minimum: 0 },
    loop: { type: 'boolean', default: false }, root: { enum: ['in_place', 'travel'], default: 'travel' },
  },
  required: ['action', 'duration'],
  additionalProperties: false,
};
const SHOT = {
  type: 'object',
  properties: { action: { type: 'string', maxLength: 400 }, loop: { type: 'boolean', default: false }, duration: { type: 'number', exclusiveMinimum: 0, default: 6 } },
  required: ['action'],
  additionalProperties: false,
};
const REFERENCE = {
  type: 'object',
  properties: { area: { type: 'array', items: { type: 'number', exclusiveMinimum: 0 }, minItems: 2, maxItems: 2, default: [0.75, 1.33] }, colour: { type: 'number', exclusiveMinimum: 0, default: 0.08 } },
  additionalProperties: false,
};
const PIXEL = {
  type: 'object',
  properties: {
    cell: { type: 'integer', enum: pixel.cells },
    palette: { oneOf: [{ type: 'string', minLength: 1 }, { type: 'array', items: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, minItems: 1, maxItems: 32 }] },
    from: { enum: ['grid', 'flat'], default: 'grid' },
    coverage: { type: 'number', exclusiveMinimum: 0, maximum: 1, default: 0.45 },
    outline: { type: 'integer', minimum: 0, maximum: 31 },
    hold: { type: 'number', minimum: 0, default: 0.02 },
  },
  required: ['cell', 'palette'],
  additionalProperties: false,
};
const GLB = { media: 'model/gltf-binary' };
const PNG = { media: 'image/png' };
const JSON_FILE = { media: 'application/json' };

const KINDS: Record<string, { params: object; inputs: Record<string, { media: string; many?: boolean }>; outputs: Record<string, { media: string; when?: string | string[] }>; output_checks: string[]; checks_when?: Record<string, string>; input_checks?: string[]; fixture: { params: Record<string, unknown>; inputs: Record<string, string> }; pick?: object; images?: boolean; data?: Record<string, { kind: string; name: string }> }> = {
  mesh: {
    params: object({ prompt: PROMPT, targets: TARGETS, candidates: { type: 'integer', minimum: 1, maximum: 1, default: 1 } }, ['prompt']),
    inputs: { image: { ...PNG, many: true } },
    outputs: { mesh: GLB, delivered: GLB, record: JSON_FILE },
    output_checks: ['generate.record', 'asset.validate', 'mesh.facing', 'asset.lighting'],
    fixture: { params: { prompt: '' }, inputs: {} },
  },
  texture: {
    params: object({ prompt: PROMPT, edit: EDIT, ...PICTURE }, ['prompt']),
    inputs: { mesh: GLB },
    outputs: { mesh: GLB, map: PNG, record: JSON_FILE, region: { ...PNG, when: 'edit' } },
    output_checks: ['generate.record', 'asset.validate', 'asset.lighting', 'texture.coverage', 'texture.seams', 'texture.edit'],
    fixture: { params: { prompt: '' }, inputs: { mesh: '' } },
    pick: { pictures: ['region', 'map'], when: 'edit', question: 'Take this texture edit? It regenerated only the region it names and kept every other texel of its source.' },
    images: true,
  },
  rig: {
    params: object({ height: { type: 'number', exclusiveMinimum: 0 } }, []),
    inputs: { mesh: GLB },
    outputs: { mesh: GLB, record: JSON_FILE },
    output_checks: ['generate.record', 'asset.validate', 'rig.weights'],
    input_checks: ['mesh.quad_ratio', 'mesh.forward'],
    fixture: { params: {}, inputs: { mesh: '' } },
  },
  animate: {
    params: object({ motion: MOTION }, ['motion']),
    inputs: { mesh: GLB },
    outputs: { clip: GLB, record: JSON_FILE },
    output_checks: ['generate.record', 'asset.validate', 'clip.profile'],
    input_checks: ['mesh.forward'],
    data: { 'profile.humanoid': { kind: 'bone_map', name: 'profile.humanoid' } },
    fixture: { params: { motion: { action: '', duration: 0 } }, inputs: { mesh: '' } },
  },
  drawing: {
    params: object({
      prompt: PROMPT, frames: { type: 'integer', minimum: 1, maximum: 65535 },
      size: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 8192 }, minItems: 2, maxItems: 2 },
      alpha: { type: 'boolean', default: true }, key: { enum: ['auto', 'magenta', 'green', 'blue'], default: 'auto' }, reference: REFERENCE, pixel: PIXEL, edit: SPRITE_EDIT, beside: SHA, motion: SHOT, ...PICTURE,
    }, ['prompt', 'frames', 'size']),
    inputs: { reference: { ...PNG, many: true }, palette: { ...JSON_FILE, many: true } },
    outputs: { 'frame.*': PNG, record: JSON_FILE, request: { ...PNG, when: ['edit', 'motion', 'beside'] }, region: { ...PNG, when: 'edit' }, clip: { media: 'video/mp4', when: 'motion' } },
    output_checks: ['generate.record', 'drawing.fringe', 'drawing.reference', 'pixel.grid'],
    checks_when: { 'pixel.grid': 'pixel' },
    input_checks: ['drawing.key', 'drawing.edit'],
    pick: { pictures: ['region'], beside: { source: 'edit.of' }, when: 'edit', question: 'Take this drawing edit? It took only the cells its change reached, and every other cell is its approved source\'s own, whose approval stands by its hash.' },
    fixture: { params: { prompt: '', frames: 1, size: [1, 1] }, inputs: {} },
    images: true,
  },
};

interface Spec { runner?: string; outputs?: Record<string, string>; job?: { params?: Record<string, any>; inputs?: Record<string, string | string[]>; made_by?: Record<string, any>; plant?: string; data?: Record<string, any> } }
type Judged = { found: string[]; readings?: Record<string, number> } | { blocked: string };
const bytesOf = (v: unknown): Buffer => Buffer.from(String(Array.isArray(v) ? v[0] ?? '' : v ?? ''), 'base64');
const listOf = (v: unknown): Buffer[] => (Array.isArray(v) ? v : v ? [v] : []).map((b) => Buffer.from(String(b), 'base64'));
const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const passed = (readings: Record<string, number> = {}): Judged => ({ found: [], readings });

function verdict(name: string, judged: Judged) {
  if ('blocked' in judged) return { outcome: 'missing', testsRun: 0, evidence: [], read: [], mask: null, failures: [{ test: name, file: 'index.ts', line: 1, stack: null, assertion: false, message: `${name}: ${judged.blocked}` }] };
  const readings = Object.fromEntries(Object.entries(judged.readings ?? {}).filter(([, v]) => Number.isFinite(v)));
  return {
    outcome: judged.found.length ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null, readings,
    failures: judged.found.map((message) => ({ test: name, file: 'index.ts', line: 1, stack: null, assertion: true, message: `${name}: ${message}` })),
  };
}
function check(name: string, judge: (spec: Spec, params: Record<string, any>) => Judged | Promise<Judged>) {
  return async (spec: Spec) => {
    try {
      return verdict(name, await judge(spec, spec?.job?.params ?? {}));
    } catch (e) {
      return verdict(name, { found: [`the check can't read the job: ${e instanceof Error ? e.message : String(e)}`] });
    }
  };
}
const glbOutputs = (spec: Spec): [string, Buffer][] => Object.entries(spec.outputs ?? {}).map(([n, b]): [string, Buffer] => [n, Buffer.from(b, 'base64')]).filter(([, b]) => b.subarray(0, 4).toString('latin1') === 'glTF');
const resultMesh = (spec: Spec): Buffer | undefined => (spec.outputs?.mesh ? bytesOf(spec.outputs.mesh) : undefined);
const descriptorOf = (spec: Spec): Descriptor | undefined => (spec.runner ? providers[spec.runner] : undefined);

async function validateAll(spec: Spec): Promise<Judged> {
  if (spec.job?.plant === 'gen-keeps-invalid') return passed();
  const found: string[] = [];
  let errors = 0;
  const seen: { glb: Buffer; v: Awaited<ReturnType<typeof validate>> }[] = [];
  for (const [name, glb] of glbOutputs(spec)) {
    const v = seen.find((s) => s.glb.equals(glb))?.v ?? (await validate(glb));
    seen.push({ glb, v });
    if ('blocked' in v) return v;
    errors += v.readings.errors ?? 0;
    found.push(...v.found.map((f: string) => `${name}: ${f}`));
  }
  return { found, readings: { errors } };
}
function onTextured(judge: (glb: Buffer, spec: Spec, params: Record<string, any>) => Judged | Promise<Judged>) {
  return (spec: Spec, params: Record<string, any>): Judged | Promise<Judged> => {
    const glb = resultMesh(spec);
    return glb && textured(glb) ? judge(glb, spec, params) : passed();
  };
}

export default async function (deep: any): Promise<void> {
  await deep.registerCheck('generate.record', check('generate.record', (spec) => (spec.job?.plant === 'gen-keeps-url' ? passed() : record(bytesOf(spec.outputs?.record), Object.fromEntries(Object.entries(spec.outputs ?? {}).map(([n, b]) => [n, Buffer.from(b, 'base64')]))))));
  await deep.registerCheck('asset.validate', check('asset.validate', (spec) => validateAll(spec)));
  await deep.registerCheck('asset.lighting', check('asset.lighting', onTextured((glb) => lighting(glb, {}))));
  await deep.registerCheck('texture.coverage', check('texture.coverage', onTextured((glb, spec) => coverage(glb, { fill: descriptorOf(spec)?.fill ?? '#808080' }))));
  await deep.registerCheck('texture.seams', check('texture.seams', onTextured((glb) => seams(glb, {}))));
  await deep.registerCheck('texture.edit', check('texture.edit', (spec, params) => {
    if (!params.edit || spec.job?.plant === 'gen-whole-map') return passed();
    return edit(bytesOf(spec.job?.inputs?.mesh), resultMesh(spec) ?? Buffer.alloc(0), { region: params.edit.region, padding: params.edit.padding });
  }));
  await deep.registerCheck('mesh.facing', check('mesh.facing', (spec) => (spec.job?.plant === 'gen-rotates-vertices' ? passed() : facing(bytesOf(spec.outputs?.delivered), resultMesh(spec) ?? Buffer.alloc(0), descriptorOf(spec)?.forward ?? '+z'))));
  await deep.registerCheck('mesh.forward', check('mesh.forward', (spec) => {
    if (spec.job?.plant === 'gen-forward-unchecked') return passed();
    const mesh = bytesOf(spec.job?.inputs?.mesh);
    const made = spec.job?.made_by?.mesh;
    const now = made?.forward?.now;
    if (typeof now === 'string') return now === '+z' ? passed() : { found: [`the input mesh ${sha256(mesh)} faces ${now}, not +z`] };
    return { blocked: `the input mesh ${sha256(mesh)} records no forward axis: ${made ? 'its made_by names none' : 'no job DeepBuild ran made it'}, so which way it faces is unknown; generate it with a mesh job, whose made_by records its forward axis` };
  }));
  await deep.registerCheck('mesh.quad_ratio', check('mesh.quad_ratio', (spec) => (spec.job?.plant === 'gen-rig-unchecked' ? passed() : quadRatio(bytesOf(spec.job?.inputs?.mesh), {}))));
  await deep.registerCheck('rig.weights', check('rig.weights', (spec) => weights(resultMesh(spec) ?? Buffer.alloc(0), {})));
  await deep.registerCheck('clip.profile', check('clip.profile', (spec) => profile(bytesOf(spec.outputs?.clip), spec.job?.data?.['profile.humanoid'], spec.job?.plant)));
  await deep.registerCheck('drawing.palette', check('drawing.palette', (spec, params) => {
    const colours = typeof params.palette === 'string' ? pixel.palettes[params.palette] : params.palette;
    return palette(bytesOf(spec.outputs?.['frame.0']), colours);
  }));
  await deep.registerCheck('drawing.fringe', check('drawing.fringe', (spec, params) => {
    const frames = Object.keys(spec.outputs ?? {}).filter((n) => n.startsWith('frame.')).sort((a, b) => Number(a.slice(6)) - Number(b.slice(6))).map((n) => bytesOf(spec.outputs![n]));
    const asked = (JSON.parse(bytesOf(spec.outputs?.record).toString('utf8') || '{}') as { made_by?: { key?: { color?: string } } }).made_by?.key?.color;
    return params.alpha === false || params.edit || params.beside ? passed() : fringe(frames, { key: asked ?? KEYS[params.key as keyof typeof KEYS] ?? KEYS.magenta });
  }));
  await deep.registerCheck('drawing.key', check('drawing.key', (spec, params) => {
    const [ref] = listOf(spec.job?.inputs?.reference);
    const lean = params.key === 'auto' && !params.edit && !params.beside && ref && spec.job?.plant !== 'key-clash-asks-magenta' ? clash(ref) : undefined;
    return lean ? { blocked: `every key clashes with the approved reference: ${shares(lean)} of its opaque pixels lean to each, 0.50% or more, so no ground is safe to ask on; name one in the job's key (magenta, green or blue) to ask on it anyway` } : passed();
  }));
  await deep.registerCheck('drawing.edit', check('drawing.edit', (spec, params) => {
    const of = params.edit?.of;
    if (typeof of !== 'string') return passed();
    const at = listOf(spec.job?.inputs?.reference).findIndex((b) => sha256(b) === of);
    if (at < 0) return { found: [`edit.of names ${of}, and no reference input has that hash`] };
    const made = [spec.job?.made_by?.reference ?? []].flat()[at] as { pick?: { ask: string; answer: 'take' | 'redo' | null } } | null | undefined;
    if (!made) return { blocked: `edit.of names ${of}, which no job DeepBuild ran stored after its checks passed, so no item may name it and it can't be edited; make it with a drawing job first` };
    if (made.pick?.answer === null) return { blocked: `edit.of names ${of}, whose pick ${made.pick.ask} is unanswered, so no item may name it yet; answer it, then edit it` };
    if (made.pick?.answer === 'redo') return { found: [`edit.of names ${of}, which you didn't take at its pick ${made.pick.ask}`] };
    return passed();
  }));
  await deep.registerCheck('drawing.reference', check('drawing.reference', (spec, params) => {
    const [ref] = listOf(spec.job?.inputs?.reference);
    if (!ref || params.edit || params.beside) return passed();
    const frames = Object.keys(spec.outputs ?? {}).filter((n) => n.startsWith('frame.')).sort((a, b) => Number(a.slice(6)) - Number(b.slice(6))).map((n) => bytesOf(spec.outputs![n]));
    return reference(frames, ref, params.motion ? { ...params.reference, area: [0, Infinity] } : params.reference ?? {});
  }));
  for (const [kind, k] of Object.entries(KINDS)) {
    await deep.registerJob(kind, {
      schema: { params: k.params, inputs: k.inputs },
      outputs: k.outputs,
      key: ['tool', 'params', 'inputs'],
      output_checks: k.output_checks,
      ...(k.checks_when && { checks_when: k.checks_when }),
      ...(k.input_checks && { input_checks: k.input_checks }),
      ...(k.pick && { pick: k.pick }),
      ...(k.images && { images: IMAGES }),
      ...(k.data && { data: k.data }),
      qualification: { fixtures: [{ name: 'empty-prompt', params: k.fixture.params, inputs: k.fixture.inputs, expect: { record: '{}' } }] },
    });
  }
  for (const { kind, tool } of manifest.job_tools) {
    const d = providers[tool]!;
    const terms = { ...(d.terms.regions && { regions: d.terms.regions }), ...(d.terms.use && { use: d.terms.use }) };
    await deep.registerJobTool(kind, {
      tool, params: KINDS[kind]!.params, run: { dir: '.', entry: `tool/${kind}.mjs` },
      cost: { usd: Math.round(d.credits[kind]! * d.credit_usd * 1e6) / 1e6 }, license: d.license, timeout_s: 900, ...(kind === 'drawing' && { decodes: true }),
      ...(Object.keys(terms).length && { terms }),
      qualification: { same_bytes: false },
    });
  }
}
