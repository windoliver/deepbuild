import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { objChest, plyScan, stlBracket } from '../../../tests/acceptance/1984/formats.ts';
import { binaryFbx } from '../../../tests/acceptance/1984-redraft-b/fbx.ts';
import { dracoGlb, meshoptKtx2Glb, uastcKtx2, wavyGrid } from '../../../tests/acceptance/1984-redraft-a/fixtures.ts';
import { bounds, readGlb, triangleCorners, validate } from '../../../tests/acceptance/1984-redraft-a/gltf.ts';
import { REPO, deepJob, openWorld, output, privateRunnerModules, stored, type Line, type Source, type World } from '../../../tests/acceptance/1984-redraft-a/helpers.ts';

const WORK = join(tmpdir(), 'deep-1984-evidence');
const SIZE = [480, 360];
const FPS = 30;
const SECONDS = 4;
const LICENSE = { name: 'CC-BY-4.0 #1984 evidence fixtures', allows: ['export', 'report'] as Source['license']['allows'] };

type Case = { id: string; title: string; source: string; tool: string; params: Line; side: string[]; frame: string };

function boxes(list: [number[], number[]][]): { positions: [number, number, number][]; polygons: number[][] } {
  const positions: [number, number, number][] = [];
  const polygons: number[][] = [];
  for (const [min, max] of list) {
    const base = positions.length;
    for (let i = 0; i < 8; i++) positions.push([i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!]);
    for (const q of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) polygons.push(q.map((v) => base + v));
  }
  return { positions, polygons };
}

const LOOK = {
  id: 'look-1984-evidence', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #1984 evidence look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', teal: '#1aa3c8' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', accent: 'teal' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

function sceneDoc(id: string, sha: string, box: { min: number[]; max: number[] }): Line {
  const centre = box.min.map((v, k) => (v + box.max[k]!) / 2);
  const reach = Math.hypot(...box.max.map((v, k) => v - box.min[k]!));
  const floor = box.min[1]!;
  const items: Line = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: centre, orbit: { azimuth: 30, elevation: 22, distance: 1.9 * reach }, fov: 40, near: 0.01 * reach, far: 40 * reach } },
    sky: { kind: 'sky@1', params: { top: [0.2, 0.3, 0.5, 1], low: [0.5, 0.55, 0.6, 1], ambient_top: [0.35, 0.35, 0.4], ambient_low: [0.15, 0.15, 0.15] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.97, 0.92], shadow: true, angle: 0.53 }, at: { rot: [-45, 150, 0] } },
    ground: { kind: 'mark.box@1', params: { size: [4 * reach, 0.002 * reach, 4 * reach], paint: { fill: { role: 'muted' } } }, at: { pos: [centre[0], floor - 0.001 * reach, centre[2]] } },
    asset: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  const withIds: Line = {};
  Object.entries(items).forEach(([key, item], n) => { withIds[key] = { id: key, name: key, order: `a${n}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a converted #1984 evidence asset.`, size: SIZE, camera: 'cam', seed: 1984, transport: { span: `${SECONDS}s` },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-1984', title: 'main', order: 'a0' } }, items: withIds,
    channels: { orbit: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 30, interp: 'linear' }, k1: { t: `${SECONDS}s`, value: 390, interp: 'linear' } } } },
  };
}

function gpuRun(calls: Line[], out: string, backend: string[] = []): Line[] {
  mkdirSync(out, { recursive: true });
  const ran = spawnSync(join(REPO, 'target/debug/deep-gpu'), ['run', ...backend], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000 });
  const answer = JSON.parse(String(ran.stdout).split('\n')[0] || '{}');
  if (!answer.ok) throw Error(`deep-gpu run: exit ${ran.status} ${String(ran.stdout).slice(0, 1500)} ${String(ran.stderr).slice(-1500)}`);
  return answer.replies;
}

function codesOf(reply: Line): string[] {
  const found = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k === 'code' && typeof x === 'string') found.add(x); walk(x); }
  };
  walk(reply);
  return [...found];
}

it('records every format converted in on the private runner, validated and drawn by the canvas', async () => {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const { draco3d, meshoptimizer } = privateRunnerModules();
  const chest = objChest();
  const tower = boxes([[[-30, -20, 0], [30, 20, 20]], [[-30, -20, 20], [0, 20, 90]]]);
  const fbx = binaryFbx({ name: 'tower', positions: tower.positions, polygons: tower.polygons }, { unitScaleFactor: 1, upAxis: 2, upAxisSign: 1, frontAxis: 1, frontAxisSign: -1, coordAxis: 0, coordAxisSign: 1 });
  const terrace = await dracoGlb(draco3d, wavyGrid(24, 16, [-1, 0, -0.7], [2, 0.35, 1.4]), 11);
  const meshopt = await meshoptKtx2Glb(await meshoptimizer(), wavyGrid(20, 20, [-0.8, 0, -0.8], [1.6, 0.25, 1.6]), await uastcKtx2(REPO));
  const sources: Source[] = [
    { name: 'tower-cm-zup.fbx', bytes: fbx, license: LICENSE },
    { name: 'chest.obj', bytes: chest.obj, license: LICENSE },
    { name: 'chest.mtl', bytes: chest.mtl, license: LICENSE },
    { name: 'wood.png', bytes: chest.png, license: LICENSE },
    { name: 'bracket-mm.stl', bytes: stlBracket(), license: LICENSE },
    { name: 'scan.ply', bytes: plyScan(), license: LICENSE },
    { name: 'terrace-draco.glb', bytes: terrace.glb, license: LICENSE },
    { name: 'grid-meshopt-ktx2.glb', bytes: meshopt.glb, license: LICENSE },
  ];
  const cases: Case[] = [
    { id: 'fbx', title: 'FBX, centimetres, Z up', source: 'tower-cm-zup.fbx', tool: 'fbx-convert@2020.3.7', params: { from: 'fbx', to: 'glb' }, side: [], frame: 'source: x 60 cm, y 40 cm, z 90 cm up' },
    { id: 'obj', title: 'OBJ with its MTL and texture', source: 'chest.obj', tool: 'mesh-import@5.3.0', params: { from: 'obj', to: 'glb', side: ['chest.mtl', 'textures/wood.png'] }, side: ['chest.mtl', 'wood.png'], frame: 'source: metres, Y up, checker texture as a side file' },
    { id: 'stl', title: 'STL, millimetres, Z up', source: 'bracket-mm.stl', tool: 'mesh-import@5.3.0', params: { from: 'stl', to: 'glb' }, side: [], frame: 'source: 240 × 160 × 45 mm, Z up' },
    { id: 'ply', title: 'PLY scan', source: 'scan.ply', tool: 'mesh-import@5.3.0', params: { from: 'ply', to: 'glb' }, side: [], frame: 'source: metres, Y up' },
    { id: 'draco', title: 'Draco .glb', source: 'terrace-draco.glb', tool: 'gltf-decode@1.0.0', params: { from: 'gltf', to: 'glb' }, side: [], frame: 'source requires KHR_draco_mesh_compression' },
    { id: 'meshopt', title: 'meshopt .glb with KTX2 images', source: 'grid-meshopt-ktx2.glb', tool: 'gltf-decode@1.0.0', params: { from: 'gltf', to: 'glb' }, side: [], frame: 'source requires EXT_meshopt_compression, KHR_mesh_quantization, KHR_texture_basisu' },
  ];
  const w: World = await openWorld(sources);
  const record: Line[] = [];
  const draw: Line[] = [];
  const before: Line[] = [];
  for (const c of cases) {
    const ran = await deepJob(w, { op: 'run', kind: 'convert', tool: c.tool, params: JSON.stringify(c.params), inputs: [{ name: 'file', sha256: w.sources[c.source]! }, ...c.side.map((s) => ({ name: 'side', sha256: w.sources[s]! }))] });
    const mesh = output(ran, 'mesh');
    const glb = stored(w, mesh.sha256);
    if (ran.value.status !== 'done' || !glb) throw Error(`${c.id}: ${ran.text.slice(0, 2000)}`);
    const report = await validate(glb);
    const box = bounds(triangleCorners(readGlb(glb)).world);
    const json = readGlb(glb).json;
    record.push({
      ...c, status: ran.value.status, source_sha256: w.sources[c.source], mesh_sha256: mesh.sha256, license: mesh.license, made_by: mesh.made_by,
      validator: { errors: report.errors, warnings: report.messages.filter((m: Line) => m.severity === 1).length }, bounds: box,
      required: json.extensionsRequired ?? [], images: (json.images ?? []).length, triangles: triangleCorners(readGlb(glb)).world.length / 9,
    });
    const assetPath = join(WORK, `${c.id}.glb`);
    writeFileSync(assetPath, glb);
    const doc = join(WORK, `${c.id}.json`);
    writeFileSync(doc, JSON.stringify(sceneDoc(`evidence-1984-${c.id}`, mesh.sha256, box)));
    draw.push({ call: 'view3d', look: LOOK, doc, size: SIZE, fps: FPS, from: 0, frames: SECONDS * FPS, capture: 'every', targets: ['final'], assets: { [mesh.sha256]: assetPath }, imports: true });
    const sourcePath = join(WORK, `${c.id}-source`);
    writeFileSync(sourcePath, Buffer.from(sources.find((s) => s.name === c.source)!.bytes));
    const sourceDoc = join(WORK, `${c.id}-source.json`);
    writeFileSync(sourceDoc, JSON.stringify(sceneDoc(`evidence-1984-${c.id}-source`, w.sources[c.source]!, box)));
    before.push({ call: 'view3d', look: LOOK, doc: sourceDoc, size: [64, 64], frames: 1, capture: [0], targets: [], assets: { [w.sources[c.source]!]: sourcePath }, imports: true, receipt: true });
  }
  const refused = gpuRun(before, join(WORK, 'source-out'), ['--backend', 'noop']).map((reply, i) => ({ id: cases[i]!.id, codes: codesOf(reply), reply: JSON.stringify(reply).slice(0, 600) }));
  const drawn = gpuRun(draw, join(WORK, 'frames'));
  const frames = drawn.map((reply, i) => ({ id: cases[i]!.id, frames: (reply.frames as Line[]).map((f) => join(WORK, 'frames', `${f.final}.png`)) }));
  writeFileSync(join(WORK, 'record.json'), JSON.stringify({ record, refused, frames }, null, 2));
}, 3_600_000);
