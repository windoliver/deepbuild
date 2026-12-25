import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chestDocument as looksOnly, chestGlb } from '../../1914/fixtures.ts';
import { imageAsset, keepInStore, meshAsset, sceneOf, type JsonObject, type JsonValue } from './fixtures.ts';

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const TIME = '/usr/bin/time';

export interface Taken { status: number | null; stdout: string; stderr: string; ms: number; peakBytes: number | null }
export function taken(command: string, args: string[], input: string, cwd = REPO): Taken {
  const counted = process.platform === 'darwin' && existsSync(TIME);
  const began = performance.now();
  const ran = spawnSync(counted ? TIME : command, counted ? ['-l', command, ...args] : args, {
    cwd, input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL', env: { ...process.env, DEEP_TARGET_TRIPLE: `${process.arch}-${process.platform}` },
  });
  const ms = performance.now() - began;
  const peak = /^\s*(\d+)\s+maximum resident set size$/m.exec(ran.stderr ?? '')?.[1];
  return { status: ran.status, stdout: ran.stdout ?? '', stderr: ran.stderr ?? '', ms, peakBytes: peak ? Number(peak) : null };
}

interface Tool { dir: string; entry: string; params: JsonObject }
interface JobRegistration { schema: { params: JsonObject } }
interface ToolRegistration { tool: string; run: { dir: string; entry: string } }
async function registeredTools(extension: string, held: Map<string, Tool>): Promise<void> {
  const root = join(REPO, 'packages', 'jobs', extension);
  const schemas: Record<string, JsonObject> = {};
  const ignore = async (): Promise<void> => undefined;
  const deep = new Proxy({}, {
    get: (_, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJob') return async (kind: string, job: JobRegistration) => { schemas[kind] = job.schema.params; };
      if (name === 'registerJobTool') return async (kind: string, tool: ToolRegistration) => { held.set(`${kind} ${tool.tool}`, { dir: join(root, tool.run.dir), entry: tool.run.entry, params: schemas[kind] ?? {} }); };
      return ignore;
    },
  });
  const extensionModule = (await import(join(root, 'index.ts'))) as { default: (deep: unknown) => Promise<void> };
  await extensionModule.default(deep);
}

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function withDefaults(schema: JsonValue | undefined, value: JsonValue): JsonValue {
  if (!isObject(schema) || schema['type'] !== 'object' || !isObject(value)) return value;
  const out: JsonObject = { ...value };
  for (const [name, field] of Object.entries(isObject(schema['properties']) ? schema['properties'] : {})) {
    if (out[name] !== undefined) out[name] = withDefaults(field, out[name]);
    else if (isObject(field) && field['default'] !== undefined) out[name] = field['default'];
  }
  return out;
}

type Files = Record<string, Buffer>;
export interface ChestJobs { files: Files; ms: number; peakBytes: number | null; runs: string[] }

export async function runChestJobs(): Promise<ChestJobs> {
  const tools = new Map<string, Tool>();
  for (const extension of ['unwrap', 'bake', 'engine']) await registeredTools(extension, tools);
  const runs: string[] = [];
  let ms = 0;
  let peak: number | null = 0;
  const job = (kind: string, tool: string, params: JsonObject, inputs: Record<string, Buffer | Buffer[]>): Files => {
    const held = tools.get(`${kind} ${tool}`);
    if (!held) throw Error(`no ${kind} job tool ${tool} among ${[...tools.keys()].join(', ')}`);
    const encoded = Object.fromEntries(Object.entries(inputs).map(([name, b]) => [name, Array.isArray(b) ? b.map((x) => x.toString('base64')) : b.toString('base64')]));
    const ran = taken(process.execPath, [join(held.dir, held.entry)], JSON.stringify({ params: withDefaults(held.params, params), inputs: encoded }), held.dir);
    ms += ran.ms;
    peak = peak === null || ran.peakBytes === null ? null : Math.max(peak, ran.peakBytes);
    runs.push(`${kind} ${(ran.ms / 1000).toFixed(1)} s`);
    if (ran.status !== 0) throw Error(`${kind} on ${tool} exits ${String(ran.status)}: ${ran.stderr.slice(-1500)}`);
    const answer = JSON.parse(ran.stdout) as { refused?: unknown; outputs?: Record<string, string> };
    if (!answer.outputs) throw Error(`${kind} on ${tool} refuses the chest: ${JSON.stringify(answer.refused)}`);
    return Object.fromEntries(Object.entries(answer.outputs).map(([name, b]) => [name, Buffer.from(b, 'base64')]));
  };
  const unwrapped = job('unwrap', 'xatlas@1.1.0', { uv: 'uv1', texel_density: 256, resolution: 1024, padding: 32 }, { mesh: chestGlb() });
  const maps = job('bake', 'deep-bake@1.0.0', { from: 'document', mode: 'atlas', maps: ['base_color', 'normal', 'metallic', 'roughness', 'emission'], size: 1024, uv: 'uv1', padding: 16 }, { document: [Buffer.from(JSON.stringify(looksOnly()))], mesh: [unwrapped['mesh']!], source: [] });
  const packed = job('pack', 'deep-pack@1.0.0', { orm: { r: 1, g: 'roughness', b: 'metallic' } }, { roughness: maps['roughness']!, metallic: maps['metallic']! });
  job('texture.encode', 'ktx@4.4.2', {}, { base_color: maps['base_color']!, emission: maps['emission']!, normal: maps['normal']!, orm: packed['orm']! });
  const shaded = job('tangents', 'mikktspace@1.0.1', { uv: 'uv1' }, { mesh: unwrapped['mesh']! });
  job('simplify', 'meshoptimizer@1.3.1', { levels: [{ ratio: 1, max_triangles: 1600 }, { ratio: 1, max_triangles: 500 }] }, { mesh: shaded['mesh']! });
  job('compress', 'gltfpack@1.3.0', {}, { mesh: shaded['mesh']! });
  return { files: { mesh: shaded['mesh']!, base_color: maps['base_color']!, normal: maps['normal']!, emission: maps['emission']!, orm: packed['orm']! }, ms, peakBytes: peak, runs };
}

export function chestDocument(store: string, files: Files): JsonObject {
  const sha = Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, keepInStore(store, bytes)]));
  const map = (name: string): JsonObject => ({ sha256: sha[name]!, uv: 'uv1' });
  return sceneOf('chest-436', {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [2, 1.5, 3], target: [0.5, 0.4, 0.25], fov: 45 } },
    wood: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 1, roughness: 1, maps: { base_color: map('base_color'), metallic_roughness: map('orm'), occlusion: map('orm'), emission: map('emission') }, normal_map: map('normal') } },
    chest: { kind: 'mesh.asset@1', params: { sha256: sha['mesh']!, node: 0 }, material: 'wood' },
  }, { assets: Object.fromEntries(Object.entries(sha).map(([name, hash]) => [`chest_${name}`, name === 'mesh' ? meshAsset(hash) : imageAsset(hash)])) });
}
