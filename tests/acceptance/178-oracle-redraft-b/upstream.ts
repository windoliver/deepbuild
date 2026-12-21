import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { ball, blocked, envSky, material, perspective, sceneDoc, sha256, shown, tilde, type JsonObject, type JsonValue, type Pinhole, type Size, type V3 } from '../178/helpers.ts';

export const AC8 = 'AC8 #178.1d1a2450';
export const AC9 = 'AC9 #178.4bb2de0c';

interface PinnedFile { name: string; blob: string; sha256: string }
export const METAL_SCENE: PinnedFile = { name: 'metallic_furnace.blend', blob: 'f6060d43e85df43a7171d6412c6a4dc1eddd95a7', sha256: '7aaeb0eb6821a1725b8e28543c72acb1d93e7778af038960061ba75bb8c61e3a' };
export const GLASS_SCENE: PinnedFile = { name: 'glass_furnace.blend', blob: '86dca889eade70d22bafbf99153393e2d39a6734', sha256: 'd002e58cd38824b80b56a80bc793f30df2eacd1c95ef1caa982207cef7cb1f8b' };
const FETCHED = join(homedir(), '.deepbuild', 'fetched', 'oracle-178-redraft-b');

function pinnedUpstream(file: PinnedFile): string {
  const path = join(FETCHED, file.name);
  if (!existsSync(path)) {
    const r = spawnSync('gh', ['api', `repos/DeepBuildAI/deepbuild/git/blobs/${file.blob}`, '--jq', '.content'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (r.status !== 0) blocked(`the upstream scene ${file.name} is not in ${tilde(FETCHED)} and gh could not fetch its blob ${file.blob} from DeepBuildAI/deepbuild (${tilde(`${r.error?.message ?? ''} ${r.stderr ?? ''}`.trim()).slice(-600)}); unblock: sign gh in with read access to DeepBuildAI/deepbuild`);
    mkdirSync(FETCHED, { recursive: true });
    writeFileSync(path, Buffer.from(r.stdout.replace(/\s/g, ''), 'base64'));
  }
  const got = sha256(readFileSync(path));
  if (got !== file.sha256) blocked(`${tilde(path)} hashes to ${got}, not the pinned ${file.sha256}; unblock: delete it so the next run fetches the pinned blob ${file.blob}`);
  return path;
}

type Rows = number[][];
interface ReadNode { node: string; distribution?: string; fresnel_type?: string; inputs: Record<string, JsonValue>; linked: string[] }
export interface SceneRead {
  tool: { version: string };
  render: { resolution: [number, number]; percentage: number };
  camera: { type: string; lens: number; sensor_width: number; sensor_fit: string; matrix: Rows };
  world: ReadNode | null;
  objects: { name: string; type: string; matrix: Rows; dimensions: [number, number, number]; material?: string | null }[];
  materials: Record<string, ReadNode | null>;
}

export function readUpstreamScene(file: PinnedFile): SceneRead {
  const run = join(process.env['DEEP_PRIVATE_RUNNER'] || join(homedir(), '.deepbuild', 'private-runner'), 'scene-read', 'run');
  try { accessSync(run, constants.X_OK); } catch { blocked(`no executable scene-read runner at ${tilde(run)} to read the upstream scene ${file.name}; unblock: install the private runner's scene-read/run there or point DEEP_PRIVATE_RUNNER at its folder`); }
  const scene = pinnedUpstream(file);
  const dir = mkdtempSync(join(tmpdir(), 'deep-178b-read-')); const out = join(dir, 'scene.json');
  try {
    const r = spawnSync(run, [scene, out], { encoding: 'utf8', timeout: 600_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0 || !existsSync(out)) blocked(`the scene-read runner ${tilde(run)} did not read ${file.name} (exit ${r.status}, ${r.signal ?? 'no signal'}): ${tilde(`${r.error?.message ?? ''} ${r.stderr ?? ''}`).slice(-800)}; unblock: make the runner read the pinned scene and exit 0`);
    return JSON.parse(readFileSync(out, 'utf8')) as SceneRead;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const ours = (p: number[]): V3 => [p[0]!, p[2]!, -p[1]!];
const column = (m: Rows, c: number): number[] => [m[0]![c]!, m[1]![c]!, m[2]![c]!];
const input = (node: ReadNode, name: string): JsonValue | undefined => node.inputs[name];
function scalar(node: ReadNode, name: string, what: string): number {
  const v = input(node, name);
  expect(typeof v, `${what}: the upstream ${name} is a number: ${shown(v)}`).toBe('number');
  return v as number;
}
function rgb(node: ReadNode, name: string, what: string): V3 {
  const v = input(node, name);
  expect(Array.isArray(v) && v.length >= 3, `${what}: the upstream ${name} is a colour: ${shown(v)}`).toBe(true);
  return [(v as number[])[0]!, (v as number[])[1]!, (v as number[])[2]!];
}

export interface Sphere { item: string; material: string; centre: V3; ior?: number }
export interface Furnace { doc: JsonObject; size: Size; cam: Pinhole; spheres: Sphere[] }
interface Shaded { node: ReadNode; what: string }

function furnaceOf(read: SceneRead, id: string, env: string, nodeKind: string, shade: (s: Shaded) => { material: string; params: JsonObject; ior?: number }): Furnace {
  expect(read.camera.type, `${id}: the upstream camera is a perspective camera`).toBe('PERSP');
  expect(read.camera.sensor_fit, `${id}: the upstream sensor fits the wider side`).toBe('AUTO');
  expect(read.world?.node, `${id}: the upstream world is one uniform background`).toBe('ShaderNodeBackground');
  expect(read.world?.linked, `${id}: nothing drives the upstream background`).toEqual([]);
  const size: Size = [Math.round((read.render.resolution[0] * read.render.percentage) / 100), Math.round((read.render.resolution[1] * read.render.percentage) / 100)];
  const position = ours(column(read.camera.matrix, 3)); const ahead = ours(column(read.camera.matrix, 2).map((v) => -v));
  const target: V3 = [position[0] + ahead[0], position[1] + ahead[1], position[2] + ahead[2]];
  const fov = (2 * Math.atan(read.camera.sensor_width / (2 * read.camera.lens)) * 180) / Math.PI;
  const items: Record<string, JsonObject> = { cam: perspective(position, target, fov), sky: envSky(env) };
  const spheres: Sphere[] = [];
  for (const o of read.objects.filter((x) => x.type === 'MESH')) {
    const what = `${id}: upstream ${o.name}`;
    const node = read.materials[o.material ?? ''];
    expect(node?.node, `${what} is shaded by one ${nodeKind}`).toBe(nodeKind);
    expect(node!.linked, `${what}: nothing drives its shader's inputs`).toEqual([]);
    expect(Math.max(...o.dimensions) - Math.min(...o.dimensions), `${what} is a sphere`).toBeLessThan(1e-4);
    const centre = ours(column(o.matrix, 3));
    const shaded = shade({ node: node!, what });
    items[shaded.material] = material(shaded.params);
    items[`ball_${shaded.material}`] = ball(o.dimensions[0] / 2, centre, shaded.material);
    spheres.push({ item: `ball_${shaded.material}`, material: shaded.material, centre, ...(shaded.ior === undefined ? {} : { ior: shaded.ior }) });
  }
  expect(spheres.length, `${id}: the upstream scene holds its nine spheres`).toBe(9);
  return { doc: sceneDoc(id, size, items), size, cam: { position, target, fov, size }, spheres };
}

export const CRITERION_ROUGHEST = 1;
export function metalFurnace(read: SceneRead, env: string): Furnace {
  const roughest = Math.max(...read.objects.filter((o) => o.type === 'MESH').map((o) => scalar(read.materials[o.material ?? '']!, 'Roughness', o.name)));
  return furnaceOf(read, 'oracle-metal-furnace', env, 'ShaderNodeBsdfMetallic', ({ node, what }) => {
    expect(node.fresnel_type, `${what}: a conductor given by its F0 and F82 tint`).toBe('F82');
    expect(rgb(node, 'Edge Tint', what), `${what}: an edge tint of 1, so white metal`).toEqual([1, 1, 1]);
    const asRead = scalar(node, 'Roughness', what); const roughness = asRead === roughest ? CRITERION_ROUGHEST : asRead;
    return { material: `metal_r${Math.round(roughness * 1000)}`, params: { base_color: [...rgb(node, 'Base Color', what), 1], metallic: 1, roughness } };
  });
}

export type GlassVariant = 'clear' | 'dispersion' | 'film';
export const FILM_THICKNESS_NM = 400;
export function glassFurnace(read: SceneRead, env: string, variant: GlassVariant): Furnace {
  return furnaceOf(read, `oracle-glass-furnace-${variant}`, env, 'ShaderNodeBsdfGlass', ({ node, what }) => {
    expect(scalar(node, 'Thin Film Thickness', what), `${what}: clear glass, no film as read`).toBe(0);
    const ior = scalar(node, 'IOR', what); const roughness = scalar(node, 'Roughness', what);
    const params: JsonObject = {
      base_color: [...rgb(node, 'Color', what), 1], metallic: 0, roughness, transmission: 1, ior,
      ...(variant === 'dispersion' ? { dispersion: 1 } : {}),
      ...(variant === 'film' ? { iridescence: { weight: 1, ior: scalar(node, 'Thin Film IOR', what), thickness: FILM_THICKNESS_NM } } : {}),
    };
    return { material: `${variant}_ior${Math.round(ior * 100)}_r${Math.round(roughness * 1000)}`, params, ior };
  });
}
