import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  ball, blocked, cleanEnv, envSky, finalCall, fmt, frameAt, framesOf, idsOf, linearOf, material, materialOf, perspective, runFinals, sceneDoc,
  sha256, shown, sub, tilde, uniformHdr, writeJson, type Ids, type JsonObject, type JsonValue, type Planted, type Rgb32, type Size, type V3,
} from '../178/helpers.ts';

export const PRIVATE_RUNNER = process.env['DEEP_PRIVATE_RUNNER'] ?? join(homedir(), '.deepbuild', 'private-runner');
const READER = join(PRIVATE_RUNNER, 'scene-read', 'run');
const CACHE = join(homedir(), '.deepbuild', 'fetched', 'oracle-178');
const SOURCE = 'DeepBuildAI/deepbuild';

export const SCENES = {
  glossy_furnace: { blob: '133eff8b93fd618758652de6bb63d0dba0225a61', sha256: '8e90e758b111456d42649bc2c8019aa4806c6b9345811fe2e843b2ba991efcf3' },
  metallic_furnace: { blob: 'f6060d43e85df43a7171d6412c6a4dc1eddd95a7', sha256: '7aaeb0eb6821a1725b8e28543c72acb1d93e7778af038960061ba75bb8c61e3a' },
  glass_furnace: { blob: '86dca889eade70d22bafbf99153393e2d39a6734', sha256: 'd002e58cd38824b80b56a80bc793f30df2eacd1c95ef1caa982207cef7cb1f8b' },
} as const;
export type SceneName = keyof typeof SCENES;

function cachedScene(name: SceneName): string {
  const pin = SCENES[name];
  const path = join(CACHE, `${pin.sha256}.blend`);
  if (existsSync(path) && sha256(readFileSync(path)) === pin.sha256) return path;
  const r = spawnSync('gh', ['api', `repos/${SOURCE}/git/blobs/${pin.blob}`, '--jq', '.content'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv() });
  if (r.error || r.status !== 0) {
    blocked(`the upstream scene ${name} is not in ${tilde(CACHE)} and gh could not fetch it as blob ${pin.blob} of ${SOURCE} (${tilde(`${r.error?.message ?? ''}${r.stderr ?? ''}`.trim()).slice(-400)}); unblock: sign gh in with read access to ${SOURCE}, or put the scene at ${tilde(path)}`);
  }
  const bytes = Buffer.from(r.stdout.replace(/\s+/g, ''), 'base64');
  expect(sha256(bytes), `the fetched ${name} hashes to its pin`).toBe(pin.sha256);
  mkdirSync(CACHE, { recursive: true });
  const part = `${path}.${process.pid}.part`;
  writeFileSync(part, bytes);
  renameSync(part, path);
  return path;
}

export interface NodeFacts { node: string; distribution?: string; fresnel_type?: string; inputs: Record<string, JsonValue>; linked: string[] }
export interface SceneFacts {
  tool: { version: string };
  render: { resolution: [number, number]; percentage: number };
  camera: { type: string; lens: number; sensor_width: number; sensor_fit: string; matrix: number[][] };
  world: NodeFacts | null;
  objects: { name: string; type: string; matrix: number[][]; dimensions: V3; material?: string | null }[];
  materials: Record<string, NodeFacts | null>;
}
export function readScene(name: SceneName, scratch: string): SceneFacts {
  try {
    accessSync(READER, constants.X_OK);
  } catch {
    blocked(`no upstream scene reader at ${tilde(READER)}; unblock: install the private runner's scene-read/run, which opens a scene in the upstream renderer's command-line build and writes its settings as README.md's Runner section says (at $DEEP_PRIVATE_RUNNER, else ~/.deepbuild/private-runner)`);
  }
  const scene = cachedScene(name);
  const out = join(scratch, `${name}.facts.json`);
  const r = spawnSync(READER, [scene, out], { cwd: scratch, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL', env: cleanEnv() });
  if (r.error || r.status !== 0 || !existsSync(out)) {
    const said = tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim()).slice(-1500);
    blocked(`the private runner's scene-read/run ${r.error ? 'could not be started' : `exited ${r.status} (${r.signal ?? 'no signal'})${existsSync(out) ? '' : ' and wrote no settings'}`} on ${name}: ${said}; unblock: make ${tilde(READER)} read the scene as README.md's Runner section says`);
  }
  const facts = JSON.parse(readFileSync(out, 'utf8')) as SceneFacts;
  const meshes = facts.objects.filter((o) => o.type === 'MESH');
  console.log(`the upstream renderer ${facts.tool.version} read ${name}: ${facts.render.resolution.join(' × ')} at ${facts.render.percentage}%, a ${facts.camera.type} camera of ${facts.camera.lens} mm on ${facts.camera.sensor_width} mm, world ${shown(facts.world, 300)}, ${meshes.length} meshes: ${meshes.map((m) => `${m.name} ${shown(facts.materials[m.material ?? ''] ?? null, 400)}`).join('; ')}`);
  return facts;
}

const ours = (v: readonly number[]): V3 => [v[0]!, v[2]!, -v[1]!];
const column = (m: number[][], c: number): V3 => [m[0]![c]!, m[1]![c]!, m[2]![c]!];
const white = (v: JsonValue | undefined): boolean => Array.isArray(v) && v.slice(0, 3).every((x) => x === 1);
function untranslated(name: SceneName, what: string, facts: unknown): never {
  expect.fail(`the pinned scene ${name} holds ${what} (${tilde(shown(facts, 600))}), which this lane has no translation for`);
}

export interface Sphere { item: string; material: string; kind: 'metal' | 'glass'; roughness: number; ior: number }
export interface Furnace { name: SceneName; size: Size; background: number; doc: JsonObject; spheres: Sphere[]; env: { sha: string; path: string } }
export const NEAR_CLEAR = 0.1;
export function furnaceOf(name: SceneName, facts: SceneFacts, out: string, keep: (s: Sphere) => boolean = () => true): Furnace {
  const cam = facts.camera;
  if (cam.type !== 'PERSP' || cam.sensor_fit !== 'AUTO') untranslated(name, 'a camera other than a perspective one fitted to its larger side', cam);
  const up = ours(column(cam.matrix, 1));
  if (Math.abs(up[1] - 1) > 1e-6) untranslated(name, 'a camera rolled off the world\'s up', cam);
  const position = ours(column(cam.matrix, 3)); const forward = ours(column(cam.matrix, 2)).map((x) => -x) as V3;
  const fov = (2 * Math.atan(cam.sensor_width / 2 / cam.lens) * 180) / Math.PI;
  const size: Size = [Math.round((facts.render.resolution[0] * facts.render.percentage) / 100), Math.round((facts.render.resolution[1] * facts.render.percentage) / 100)];

  const world = facts.world;
  const colour = world?.inputs['Color']; const strength = world?.inputs['Strength'];
  if (!world || world.node !== 'ShaderNodeBackground' || world.linked.length || !Array.isArray(colour) || colour[0] !== colour[1] || colour[1] !== colour[2] || typeof colour[0] !== 'number' || typeof strength !== 'number') {
    untranslated(name, 'a world other than one uniform grey background', world);
  }
  const background = (colour[0] as number) * strength;

  const items: Record<string, JsonObject> = {};
  const spheres: Sphere[] = [];
  for (const o of facts.objects) {
    if (o.type === 'CAMERA') continue;
    if (o.type !== 'MESH') untranslated(name, `an object of type ${o.type}`, o);
    const [dx, dy, dz] = o.dimensions;
    if (Math.abs(dx - dy) > 1e-4 || Math.abs(dy - dz) > 1e-4) untranslated(name, `a mesh that is not a sphere, ${o.name}`, o);
    const n = facts.materials[o.material ?? ''];
    if (!n || n.linked.length) untranslated(name, `a material other than one unlinked shader node on ${o.name}`, n);
    const roughness = n.inputs['Roughness']; const anisotropy = n.inputs['Anisotropy'] ?? 0; const film = n.inputs['Thin Film Thickness'] ?? 0;
    if (typeof roughness !== 'number' || anisotropy !== 0 || film !== 0) untranslated(name, `a shader with anisotropy or a thin film, or no roughness, on ${o.name}`, n);
    let sphere: Sphere; let params: JsonObject;
    if ((n.node === 'ShaderNodeBsdfAnisotropic' && white(n.inputs['Color'])) || (n.node === 'ShaderNodeBsdfMetallic' && n.fresnel_type === 'F82' && white(n.inputs['Base Color']) && white(n.inputs['Edge Tint']))) {
      const id = `metal_r${Math.round(roughness * 1000)}`;
      sphere = { item: `${id}_ball`, material: id, kind: 'metal', roughness, ior: 0 };
      params = { base_color: [1, 1, 1, 1], metallic: 1, roughness };
    } else if (n.node === 'ShaderNodeBsdfGlass' && white(n.inputs['Color']) && typeof n.inputs['IOR'] === 'number') {
      const ior = n.inputs['IOR']; const id = `glass_r${Math.round(roughness * 1000)}_ior${Math.round(ior * 1000)}`;
      sphere = { item: `${id}_ball`, material: id, kind: 'glass', roughness, ior };
      params = { base_color: [1, 1, 1, 1], metallic: 0, roughness, transmission: 1, ior };
    } else {
      untranslated(name, `a shader other than white glossy, white F82 metal or white glass on ${o.name}`, n);
    }
    if (!keep(sphere)) continue;
    expect(items[sphere.material], `${name}: one sphere a material`).toBeUndefined();
    items[sphere.material] = material(params);
    items[sphere.item] = ball(dx / 2, ours(column(o.matrix, 3)), sphere.material);
    spheres.push(sphere);
  }
  const env = uniformHdr(out);
  const sky = envSky(env.sha);
  const doc = sceneDoc(`upstream-${name.replace('_', '-')}`, size, {
    cam: perspective(position, [position[0] + forward[0] * 10, position[1] + forward[1] * 10, position[2] + forward[2] * 10], fov),
    sky: { ...sky, params: { ...(sky['params'] as JsonObject), environment: { from: env.sha, intensity: background } } },
    ...items,
  });
  return { name, size, background, doc, spheres, env };
}

export function offTheBackground(img: Rgb32, ids: Ids, doc: JsonObject, level: number): string[] {
  const off = new Map<string, { count: number; worst: number; at: string }>();
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) for (let c = 0; c < 3; c++) {
    const v = img.at(x, y, c);
    if (Math.abs(v - level) <= 0.01 * level) continue;
    const key = materialOf(doc, ids(x, y)); const seen = off.get(key) ?? { count: 0, worst: level, at: '' };
    seen.count += 1;
    if (!(Math.abs(seen.worst - level) >= Math.abs(v - level))) { seen.worst = v; seen.at = `(${x}, ${y}) ${'rgb'[c]}`; }
    off.set(key, seen);
  }
  return [...off].map(([key, s]) => `${key}: ${s.count} pixel channels are off the background ${fmt(level)} by more than 1%, the worst ${fmt(s.worst)} at ${s.at}`);
}

export function renderFurnaces(bin: string, out: string, furnaces: Furnace[], planted?: Planted): string[] {
  const calls = furnaces.map((f) => finalCall(writeJson(out, f.name, f.doc), { path: { samples: 1024 }, size: f.size, store: sub(out, `store-${f.name}`), assets: { [f.env.sha]: f.env.path } }));
  const replies = runFinals(bin, out, calls, planted);
  return furnaces.flatMap((f, i) => {
    const what = `the upstream ${f.name}`;
    const frame = frameAt(framesOf(replies[i]!, what), 0, what);
    const ids = idsOf(out, frame, what);
    const seen = new Set<string | null>();
    for (let y = 0; y < f.size[1]; y++) for (let x = 0; x < f.size[0]; x++) seen.add(ids(x, y));
    const unseen = f.spheres.filter((s) => !seen.has(s.item)).map((s) => `${materialOf(f.doc, s.item)} shows in no pixel of the object-ID pass`);
    return [...unseen, ...offTheBackground(linearOf(out, frame, f.size, what), ids, f.doc, f.background)].map((s) => `${f.name}: ${s}`);
  });
}
