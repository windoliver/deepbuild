import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  ball, blocked, envSky, finalCall, frameAt, framesOf, furnaceFailures, idsOf, linearOf, material, perspective, runFinals, sceneDoc, sha256, shown,
  sub, tilde, writeJson, type Ids, type JsonObject, type Pinhole, type Planted, type Rgb32, type Size, type V3,
} from '../178/helpers.ts';

interface UpstreamFile { name: string; blob: string; sha256: string }
export const METALLIC_FURNACE: UpstreamFile = { name: 'metallic_furnace.blend', blob: 'f6060d43e85df43a7171d6412c6a4dc1eddd95a7', sha256: '7aaeb0eb6821a1725b8e28543c72acb1d93e7778af038960061ba75bb8c61e3a' };
export const GLASS_FURNACE: UpstreamFile = { name: 'glass_furnace.blend', blob: '86dca889eade70d22bafbf99153393e2d39a6734', sha256: 'd002e58cd38824b80b56a80bc793f30df2eacd1c95ef1caa982207cef7cb1f8b' };
const FETCHED = join(homedir(), '.deepbuild', 'fetched', 'oracle-178-redraft-a');
const VENDOR = 'DeepBuildAI/deepbuild';

function fetchBlob(file: UpstreamFile, path: string): string {
  const r = spawnSync('gh', ['api', `repos/${VENDOR}/git/blobs/${file.blob}`, '--jq', '.content'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return `gh api repos/${VENDOR}/git/blobs/${file.blob} failed: ${(r.error?.message ?? r.stderr ?? '').trim().slice(0, 400)}`;
  mkdirSync(FETCHED, { recursive: true });
  writeFileSync(path, Buffer.from(r.stdout.replace(/\s/g, ''), 'base64'));
  return '';
}
function upstreamFile(file: UpstreamFile): string {
  const path = join(FETCHED, file.name);
  const said = existsSync(path) && sha256(readFileSync(path)) === file.sha256 ? '' : fetchBlob(file, path);
  const got = existsSync(path) ? sha256(readFileSync(path)) : 'nothing';
  if (said !== '' || got !== file.sha256) {
    blocked(`the upstream renderer's test scene ${file.name} (git blob ${file.blob} of ${VENDOR}'s oracle vendor copy) is not at ${tilde(path)} with SHA-256 ${file.sha256} (found ${got}${said ? `; ${tilde(said)}` : ''}). Unblock: give gh read access to ${VENDOR} on this machine, or put that file there`);
  }
  return path;
}

function sceneReader(): string {
  const root = process.env['DEEP_PRIVATE_RUNNER'] ?? join(homedir(), '.deepbuild', 'private-runner');
  const run = join(root, 'scene-read', 'run');
  try { accessSync(run, constants.X_OK); } catch {
    blocked(`the private runner's scene reader ${tilde(run)} is not an executable here, so the upstream scene can't be read. Unblock: install the private runner with scene-read/run under DEEP_PRIVATE_RUNNER or ~/.deepbuild/private-runner`);
  }
  return run;
}
type Matrix = number[][];
export interface SceneFacts {
  render: { resolution: [number, number]; percentage: number };
  camera: { type: string; lens: number; sensor_width: number; sensor_fit: string; matrix: Matrix };
  world: { node: string; inputs: Record<string, unknown>; linked: string[] } | null;
  objects: { name: string; type: string; matrix: Matrix; dimensions: V3; material?: string | null }[];
  materials: Record<string, { node: string; distribution?: string; fresnel_type?: string; inputs: Record<string, unknown>; linked: string[] } | null>;
}
export function readUpstreamScene(file: UpstreamFile, out: string): SceneFacts {
  const scene = upstreamFile(file); const run = sceneReader(); const json = join(out, `${file.name}.facts.json`);
  const r = spawnSync(run, [scene, json], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (r.status !== 0 || !existsSync(json)) {
    blocked(`the private runner's scene reader ${tilde(run)} failed on ${file.name} (exit ${r.status}, ${r.signal ?? 'no signal'}): ${tilde(`${r.error?.message ?? ''} ${(r.stderr ?? '').slice(-1500)}`)}. Unblock: make scene-read/run read ${file.name} and write its facts`);
  }
  return JSON.parse(readFileSync(json, 'utf8')) as SceneFacts;
}

const toOurAxes = (v: number[]): V3 => [v[0]!, v[2]!, -v[1]!];
const translationOf = (m: Matrix): V3 => toOurAxes([m[0]![3]!, m[1]![3]!, m[2]![3]!]);
const columnOf = (m: Matrix, c: number): V3 => toOurAxes([m[0]![c]!, m[1]![c]!, m[2]![c]!]);
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nearly = (a: unknown, b: number[], what: string): void => {
  expect(Array.isArray(a) && a.length >= b.length && b.every((x, i) => Math.abs(Number((a as number[])[i]) - x) < 1e-6), `${what} is ${shown(b)}: ${shown(a)}`).toBe(true);
};

export interface Furnace { doc: JsonObject; size: Size; camera: Pinhole; balls: { id: string; material: string; at: V3 }[] }
interface Sphere { name: string; at: V3; radius: number; material: string }
function frameOf(facts: SceneFacts, what: string): { size: Size; camera: Pinhole; spheres: Sphere[] } {
  const [w, h] = facts.render.resolution; const size: Size = [Math.round((w * facts.render.percentage) / 100), Math.round((h * facts.render.percentage) / 100)];
  expect(facts.camera.type, `${what}: the upstream camera is a perspective one`).toBe('PERSP');
  expect(size[0], `${what}: the upstream frame is square, so its sensor fit sets no aspect`).toBe(size[1]);
  const position = translationOf(facts.camera.matrix); const forward = columnOf(facts.camera.matrix, 2).map((x) => -x) as V3;
  nearly(columnOf(facts.camera.matrix, 1), [0, 1, 0], `${what}: the upstream camera's up, in our axes`);
  const depth = -dot(position, forward);
  expect(depth, `${what}: the upstream camera looks toward the scene's origin`).toBeGreaterThan(0);
  const camera: Pinhole = { position, target: [position[0] + forward[0] * depth, position[1] + forward[1] * depth, position[2] + forward[2] * depth], fov: (2 * Math.atan(facts.camera.sensor_width / 2 / facts.camera.lens) * 180) / Math.PI, size };
  const world = facts.world;
  expect(world?.node, `${what}: the upstream world is one background`).toBe('ShaderNodeBackground');
  expect(world!.linked, `${what}: the upstream world's background is uniform, with nothing linked`).toEqual([]);
  const grey = world!.inputs['Color'] as number[];
  nearly(grey, [grey[0]!, grey[0]!, grey[0]!], `${what}: the upstream world's color is grey`);
  const spheres = facts.objects.filter((o) => o.type === 'MESH').map((o) => {
    nearly(o.dimensions, [o.dimensions[0], o.dimensions[0], o.dimensions[0]], `${what}: ${o.name} is as wide as it is deep and tall`);
    expect(typeof o.material, `${what}: ${o.name} has a material`).toBe('string');
    return { name: o.name, at: translationOf(o.matrix), radius: o.dimensions[0] / 2, material: o.material! };
  });
  expect(spheres.length, `${what}: the upstream scene holds its spheres`).toBeGreaterThan(0);
  return { size, camera, spheres };
}
function furnaceOf(id: string, env: string, frame: { size: Size; camera: Pinhole }, balls: { at: V3; radius: number; material: string; params: JsonObject }[]): Furnace {
  const items: Record<string, JsonObject> = { cam: perspective(frame.camera.position, frame.camera.target, frame.camera.fov), sky: envSky(env) };
  for (const b of balls) items[b.material] = material(b.params);
  balls.forEach((b, k) => { items[`ball_${k}`] = ball(b.radius, b.at, b.material); });
  return { doc: sceneDoc(id, frame.size, items), size: frame.size, camera: frame.camera, balls: balls.map((b, k) => ({ id: `ball_${k}`, material: b.material, at: b.at })) };
}

const rounded = (x: unknown): number => Math.round(Number(x) * 1000) / 1000;
const permille = (x: number): number => Math.round(x * 1000);
const whiteMetal = (roughness: number): JsonObject => ({ base_color: [1, 1, 1, 1], metallic: 1, roughness });
export function metalFurnaces(facts: SceneFacts, env: string): { grid: Furnace; roughest: Furnace } {
  const frame = frameOf(facts, 'the upstream metallic furnace');
  const balls = frame.spheres.map((s) => {
    const m = facts.materials[s.material];
    expect(m?.node, `the upstream metallic furnace: ${s.material} is a metallic lobe`).toBe('ShaderNodeBsdfMetallic');
    expect(m!.fresnel_type, `the upstream metallic furnace: ${s.material} takes its Fresnel from its base color and edge tint`).toBe('F82');
    expect(m!.linked, `the upstream metallic furnace: ${s.material} has nothing linked`).toEqual([]);
    nearly(m!.inputs['Base Color'], [1, 1, 1, 1], `the upstream metallic furnace: ${s.material}'s base color`);
    nearly(m!.inputs['Edge Tint'], [1, 1, 1, 1], `the upstream metallic furnace: ${s.material}'s edge tint`);
    expect(m!.inputs['Anisotropy'], `the upstream metallic furnace: ${s.material} is isotropic`).toBe(0);
    expect(m!.inputs['Thin Film Thickness'], `the upstream metallic furnace: ${s.material} has no thin film`).toBe(0);
    const roughness = rounded(m!.inputs['Roughness']);
    return { at: s.at, radius: s.radius, material: `metal_r${permille(roughness)}`, params: whiteMetal(roughness) };
  });
  const centre = [...frame.spheres].sort((a, b) => Math.hypot(...a.at) - Math.hypot(...b.at))[0]!;
  return {
    grid: furnaceOf('upstream-metallic-furnace', env, frame, balls),
    roughest: furnaceOf('upstream-metallic-furnace-roughness-1', env, frame, [{ at: centre.at, radius: centre.radius, material: 'metal_r1000', params: whiteMetal(1) }]),
  };
}

const CRITERION_IOR = 1.5;
type GlassVariant = 'clear' | 'dispersion' | 'iridescence';
export function glassFurnace(facts: SceneFacts, env: string): Furnace {
  const frame = frameOf(facts, 'the upstream glass furnace');
  const balls = frame.spheres.map((s) => {
    const m = facts.materials[s.material];
    expect(m?.node, `the upstream glass furnace: ${s.material} is a glass lobe`).toBe('ShaderNodeBsdfGlass');
    expect(m!.linked, `the upstream glass furnace: ${s.material} has nothing linked`).toEqual([]);
    nearly(m!.inputs['Color'], [1, 1, 1, 1], `the upstream glass furnace: ${s.material}'s color, so it attenuates nothing`);
    expect(m!.inputs['Anisotropy'], `the upstream glass furnace: ${s.material} is isotropic`).toBe(0);
    expect(m!.inputs['Thin Film Thickness'], `the upstream glass furnace: ${s.material} has no thin film`).toBe(0);
    const roughness = rounded(m!.inputs['Roughness']); const ior = rounded(m!.inputs['IOR']);
    const variant: GlassVariant = ior === CRITERION_IOR ? 'clear' : ior < CRITERION_IOR ? 'dispersion' : 'iridescence';
    const params: JsonObject = {
      base_color: [1, 1, 1, 1], metallic: 0, roughness, transmission: 1, ior: CRITERION_IOR,
      ...(variant === 'dispersion' ? { dispersion: 1 } : {}),
      ...(variant === 'iridescence' ? { iridescence: { weight: 1, ior: rounded(m!.inputs['Thin Film IOR']), thickness: 400 } } : {}),
    };
    return { at: s.at, radius: s.radius, material: `glass_${variant}_r${permille(roughness)}`, params };
  });
  for (const v of ['clear', 'dispersion', 'iridescence']) expect(balls.filter((b) => b.material.startsWith(`glass_${v}_`)).length, `the upstream glass furnace gives the ${v} glass a place`).toBeGreaterThan(0);
  return furnaceOf('upstream-glass-furnace', env, frame, balls);
}

export interface Traced { failures: string[]; img: Rgb32; ids: Ids }
export function traceFurnace(bin: string, out: string, env: { sha: string; path: string }, furnace: Furnace, what: string, planted?: Planted): Traced {
  const call = finalCall(writeJson(out, furnace.doc['id'] as string, furnace.doc), { path: { samples: 1024 }, size: furnace.size, store: sub(out, 'store'), assets: { [env.sha]: env.path } });
  const [reply] = runFinals(bin, out, [call], planted);
  const frame = frameAt(framesOf(reply!, what), 0, what);
  const img = linearOf(out, frame, furnace.size, what); const ids = idsOf(out, frame, what);
  return { failures: furnaceFailures(img, ids, furnace.doc), img, ids };
}
