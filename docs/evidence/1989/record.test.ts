import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { crc32, deflateSync } from 'node:zlib';
import { MATERIAL, materialxDocument, plantedLinearBaseColorBaker, uvSphereGlb } from '../../../tests/acceptance/1989/fixtures.ts';
import { readGlb, readMaterialAtTriangleCentres, validatorErrors } from '../../../tests/acceptance/1989/gltf.ts';
import { MTLX_TOOL, REPO, openWorld, output, plantedTool, privateRunnerHolding, stored, type Line, type Source, type World } from '../../../tests/acceptance/1989/helpers.ts';

const WORK = join(tmpdir(), 'deep-1989-evidence');
const SIZE = [480, 360];
const FPS = 30;
const SECONDS = 4;
const LICENSE = { name: 'CC0-1.0 #1989 evidence fixtures', allows: ['export', 'report'] as Source['license']['allows'] };
const PLANTED = 'planted-linear-bake@1.0.0';

const mtlx = (name: string, inputs: string[], graph = ''): Buffer => Buffer.from([
  '<?xml version="1.0"?>', '<materialx version="1.39">', graph,
  `  <standard_surface name="SR_${name}" type="surfaceshader">`, ...inputs.map((i) => `    ${i}`), '  </standard_surface>',
  `  <surfacematerial name="M_${name}" type="material"><input name="surfaceshader" type="surfaceshader" nodename="SR_${name}" /></surfacematerial>`,
  '</materialx>', '',
].join('\n'));

const CHECKER = mtlx('checker', ['<input name="base" type="float" value="1" />', '<input name="base_color" type="color3" nodegraph="NG_checker" output="out" />', '<input name="specular_roughness" type="float" value="0.55" />'],
  '  <nodegraph name="NG_checker"><image name="tex" type="color3"><input name="file" type="filename" value="textures/checker.png" colorspace="srgb_texture" /></image><output name="out" type="color3" nodename="tex" /></nodegraph>');
const GLAZE = mtlx('glaze', ['<input name="base" type="float" value="1" />', '<input name="base_color" type="color3" value="0.1, 0.35, 0.8" />', '<input name="specular_roughness" type="float" value="0.2" />',
  '<input name="specular_IOR" type="float" value="1.7" />', '<input name="coat" type="float" value="1" />', '<input name="coat_roughness" type="float" value="0.05" />',
  '<input name="emission" type="float" value="0.1" />', '<input name="emission_color" type="color3" value="1, 0.5, 0.1" />', '<input name="coat_IOR" type="float" value="1.6" />']);

function checkerPng(): Buffer {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data.set(((x >> 4) + (y >> 4)) % 2 ? [235, 200, 60, 255] : [40, 70, 190, 255], (y * n + x) * 4);
  const chunk = (type: string, body: Buffer) => { const head = Buffer.alloc(8); head.writeUInt32BE(body.length); head.write(type, 4, 'latin1'); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body]))); return Buffer.concat([head, body, tail]); };
  const ihdr = Buffer.from([0, 0, 0, n, 0, 0, 0, n, 8, 6, 0, 0, 0]);
  const rows = Buffer.concat(Array.from({ length: n }, (_, y) => Buffer.concat([Buffer.alloc(1), Buffer.from(data.subarray(y * n * 4, (y + 1) * n * 4))])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const LOOK = {
  id: 'look-1989-evidence', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #1989 evidence look.',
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

function sceneDoc(id: string, sha: string): Line {
  const items: Line = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 30, elevation: 18, distance: 4.2 }, fov: 40, near: 0.05, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0.2, 0.3, 0.5, 1], low: [0.5, 0.55, 0.6, 1], ambient_top: [0.35, 0.35, 0.4], ambient_low: [0.15, 0.15, 0.15] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.97, 0.92], shadow: true, angle: 0.53 }, at: { rot: [-45, 150, 0] } },
    ground: { kind: 'mark.box@1', params: { size: [8, 0.004, 8], paint: { fill: { role: 'muted' } } }, at: { pos: [0, -1.002, 0] } },
    asset: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  const withIds: Line = {};
  Object.entries(items).forEach(([key, item], n) => { withIds[key] = { id: key, name: key, order: `a${n}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #1989 MaterialX bake.`, size: SIZE, camera: 'cam', seed: 1989, transport: { span: `${SECONDS}s` },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-1989', title: 'main', order: 'a0' } }, items: withIds,
    channels: { orbit: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 30, interp: 'linear' }, k1: { t: `${SECONDS}s`, value: 390, interp: 'linear' } } } },
  };
}

function gpuRun(calls: Line[], out: string): Line[] {
  mkdirSync(out, { recursive: true });
  const ran = spawnSync(join(REPO, 'target/debug/deep-gpu'), ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000 });
  const answer = JSON.parse(String(ran.stdout).split('\n')[0] || '{}');
  if (!answer.ok) throw Error(`deep-gpu run: exit ${ran.status} ${String(ran.stdout).slice(0, 1500)} ${String(ran.stderr).slice(-1500)}`);
  return answer.replies;
}

type Ran = { isError: boolean; value: Line; text: string };
async function job(w: World, args: Line): Promise<Ran> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : JSON.stringify(reply.error ?? {});
  return { isError: result.isError === true, value: (result.structuredContent ?? (() => { try { return JSON.parse(text); } catch { return {}; } })()) as Line, text };
}

const bake = (w: World, tool: string, file: string, material: string, onto: string, side: [string, string][] = []) => job(w, {
  op: 'run', kind: 'convert', tool,
  params: JSON.stringify({ from: 'mtlx', to: 'glb', material, onto: w.sources[onto], size: 512, ...(side.length ? { side: side.map(([uri]) => uri) } : {}) }),
  inputs: [{ name: 'file', sha256: w.sources[file] }, { name: 'onto', sha256: w.sources[onto] }, ...side.map(([, name]) => ({ name: 'side', sha256: w.sources[name] }))],
});

async function facts(id: string, title: string, mtlxName: string, ran: Ran, glb: Buffer | null, w: World | null): Promise<Line> {
  const fact: Line = { id, title, source: mtlxName, status: ran.value.status, answer: ran.value.status === 'done' ? '' : ran.text.slice(0, 1200) };
  if (!glb) return fact;
  const g = readGlb(glb);
  const reads = readMaterialAtTriangleCentres(g);
  const mean = (f: (r: Line) => number) => reads.reduce((s, r) => s + f(r), 0) / reads.length;
  const material = g.json.materials?.[0] ?? {};
  const image = (index: number | undefined) => (index === undefined ? null : (() => { const v = g.json.bufferViews[g.json.images[g.json.textures[index].source].bufferView]; return g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength); })());
  const base = image(material.pbrMetallicRoughness?.baseColorTexture?.index);
  if (base) writeFileSync(join(WORK, `${id}-base.png`), base);
  const receipt = w ? stored(w, output(ran, 'receipt').sha256) : null;
  return {
    ...fact, mesh_sha256: output(ran, 'mesh').sha256, license: output(ran, 'mesh').license,
    validator_errors: (await validatorErrors(glb)).length,
    base_color: [0, 1, 2].map((c) => mean((r) => r.baseColor[c])), roughness: mean((r) => r.roughness),
    extensions: Object.keys(material.extensions ?? {}), images: (g.json.images ?? []).length,
    dropped: receipt ? JSON.parse(receipt.toString('utf8')).dropped : null, base_png: base ? `${id}-base.png` : null,
  };
}

it('records MaterialX bakes on the private runner, the planted baker and the mesh without uv0, and draws each kept .glb in the canvas', async () => {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const sources: Source[] = [
    { name: 'terracotta.mtlx', bytes: materialxDocument(), license: LICENSE },
    { name: 'checker.mtlx', bytes: CHECKER, license: LICENSE },
    { name: 'checker.png', bytes: checkerPng(), license: LICENSE },
    { name: 'glaze.mtlx', bytes: GLAZE, license: LICENSE },
    { name: 'uv_sphere.glb', bytes: uvSphereGlb('uv_sphere', true, 48, 24), license: LICENSE },
    { name: 'bare_sphere.glb', bytes: uvSphereGlb('bare_sphere', false, 48, 24), license: LICENSE },
  ];
  const real = await openWorld(sources, await privateRunnerHolding(MTLX_TOOL));
  const record: Line[] = [];
  const kept: { id: string; sha: string; glb: Buffer }[] = [];
  for (const [id, title, file, material, onto, side] of [
    ['terracotta', 'standard_surface: base color (0.8, 0.2, 0.1), metal 1, roughness 0.3, subsurface 0.5', 'terracotta.mtlx', MATERIAL, 'uv_sphere.glb', []],
    ['checker', 'standard_surface: base color from an sRGB image, roughness 0.55', 'checker.mtlx', 'M_checker', 'uv_sphere.glb', [['textures/checker.png', 'checker.png']]],
    ['glaze', 'standard_surface: coat, IOR 1.7, orange emission 0.1, coat IOR 1.6', 'glaze.mtlx', 'M_glaze', 'uv_sphere.glb', []],
    ['no-uv0', 'the same terracotta onto a sphere without uv0', 'terracotta.mtlx', MATERIAL, 'bare_sphere.glb', []],
    ['missing-image', 'the checker material without its image as a side file', 'checker.mtlx', 'M_checker', 'uv_sphere.glb', []],
  ] as [string, string, string, string, string, [string, string][]][]) {
    const ran = await bake(real, MTLX_TOOL, file, material, onto, side);
    const glb = stored(real, output(ran, 'mesh').sha256);
    record.push({ ...(await facts(id, title, file, ran, glb, real)), tool: MTLX_TOOL });
    if (glb) kept.push({ id, sha: output(ran, 'mesh').sha256, glb });
  }
  const planted = await plantedTool(PLANTED, plantedLinearBaseColorBaker);
  const twin = await openWorld(sources.filter((s) => /terracotta|uv_sphere/.test(s.name)), planted.writer);
  const ran = await bake(twin, PLANTED, 'terracotta.mtlx', MATERIAL, 'uv_sphere.glb');
  const wrote = planted.wrote[0]!;
  record.push({ ...(await facts('planted', 'a planted baker that writes linear values into the sRGB base color map', 'terracotta.mtlx', ran, wrote, null)), tool: PLANTED, kept: Boolean(output(ran, 'mesh').sha256) });
  kept.push({ id: 'planted', sha: createHash('sha256').update(wrote).digest('hex'), glb: wrote });
  const draw = kept.map(({ id, sha, glb }) => {
    const path = join(WORK, `${id}.glb`);
    writeFileSync(path, glb);
    const doc = join(WORK, `${id}.json`);
    writeFileSync(doc, JSON.stringify(sceneDoc(`evidence-1989-${id}`, sha)));
    return { call: 'view3d', look: LOOK, doc, size: SIZE, fps: FPS, from: 0, frames: SECONDS * FPS, capture: 'every', targets: ['final'], assets: { [sha]: path }, imports: true };
  });
  const drawn = gpuRun(draw, join(WORK, 'frames'));
  const frames = drawn.map((reply, i) => ({ id: kept[i]!.id, frames: (reply.frames as Line[]).map((f) => join(WORK, 'frames', `${f.final}.png`)) }));
  writeFileSync(join(WORK, 'record.json'), JSON.stringify({ record, frames }, null, 2));
}, 3_600_000);
