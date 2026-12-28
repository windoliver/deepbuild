import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { MISSING_PART, PRESENT_PART, colladaCubeCentimetresZUp, colladaRobotArm, kmzOf, ldrawBox, ldrawLibrary, ldrawModelWithParts, threeMfCube } from '../../../tests/acceptance/1987/fixtures.ts';
import { baseColors, bounds, readGlb, validate, worldPoints } from '../../../tests/acceptance/1987/gltf.ts';
import { REPO, convertIn, openWorld, output, receiptOf, sha256, stored, type Line, type Source, type World } from '../../../tests/acceptance/1987/helpers.ts';

const WORK = join(tmpdir(), 'deep-1987-evidence');
const SIZE = [480, 360];
const FPS = 30;
const SECONDS = 4;
const FIXTURES = join(REPO, 'packages/jobs/asset-tools/fixtures/convert');
const fixture = (name: string): Buffer => readFileSync(join(FIXTURES, name));
const LIBRARY = ldrawLibrary();

function md2Box(): Buffer {
  const verts = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? 100 : 0, i & 2 ? 60 : 0, i & 4 ? 40 : 0]);
  const tris = [[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]];
  const frameSize = 40 + verts.length * 4;
  const ofsSkins = 68;
  const ofsSt = ofsSkins;
  const ofsTris = ofsSt + 4;
  const ofsFrames = ofsTris + tris.length * 12;
  const end = ofsFrames + frameSize;
  const b = Buffer.alloc(end);
  b.write('IDP2', 0, 'latin1');
  [8, 64, 64, frameSize, 0, verts.length, 1, tris.length, 0, 1, ofsSkins, ofsSt, ofsTris, ofsFrames, end, end].forEach((v, i) => b.writeInt32LE(v, 4 + i * 4));
  tris.forEach((t, n) => [t[0]!, t[2]!, t[1]!, 0, 0, 0].forEach((v, k) => b.writeUInt16LE(v, ofsTris + n * 12 + k * 2)));
  [0.01, 0.01, 0.01, 0, 0, 0].forEach((v, i) => b.writeFloatLE(v, ofsFrames + i * 4));
  b.write('idle1', ofsFrames + 24, 'latin1');
  verts.forEach((p, v) => p.forEach((c, k) => { b[ofsFrames + 40 + v * 4 + k] = c; }));
  return b;
}

type Case = { id: string; title: string; source: string; tool: string; params: Line; more?: Record<string, string[]>; frame: string };

const LOOK = {
  id: 'look-1987-evidence', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #1987 evidence look.',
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
    format: 1, id, profile: 'scene', title: id, description: `${id}: a converted #1987 evidence asset.`, size: SIZE, camera: 'cam', seed: 1987, transport: { span: `${SECONDS}s` },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-1987', title: 'main', order: 'a0' } }, items: withIds,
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

it('records every #1987 format converted in on the private runner, validated and drawn by the canvas', async () => {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const sources: Source[] = [
    { name: 'cube-cm-zup.dae', bytes: colladaCubeCentimetresZUp() },
    { name: 'cube-cm-zup.kmz', bytes: kmzOf(colladaCubeCentimetresZUp()) },
    { name: 'cube-20mm.3mf', bytes: threeMfCube() },
    { name: 'box.ldr', bytes: ldrawBox() },
    { name: 'ldraw-library.zip', bytes: LIBRARY },
    { name: 'robot-arm.dae', bytes: colladaRobotArm() },
    { name: 'bracket.3ds', bytes: fixture('bracket.3ds') },
    { name: 'block.amf', bytes: fixture('block.amf') },
    { name: 'panel.wrl', bytes: fixture('panel.wrl') },
    { name: 'box.md2', bytes: md2Box() },
    { name: 'panel-lwo3.lwo', bytes: fixture('panel-lwo3.lwo') },
    { name: 'parts.ldr', bytes: ldrawModelWithParts([PRESENT_PART, MISSING_PART]) },
    { name: 'brick-missing.kmz', bytes: kmzOf(colladaCubeCentimetresZUp('fixture', '../images/brick.png')) },
  ];
  const ldr = { from: 'ldr', to: 'glb', parts: sha256(LIBRARY) };
  const cases: Case[] = [
    { id: 'dae', title: 'Collada, centimetres, Z up', source: 'cube-cm-zup.dae', tool: 'dae-convert@1.0.0', params: { from: 'dae', to: 'glb' }, frame: 'source: a cube 100 units, <unit meter="0.01">, Z_UP' },
    { id: 'kmz', title: 'KMZ (the same Collada, zipped)', source: 'cube-cm-zup.kmz', tool: 'dae-convert@1.0.0', params: { from: 'kmz', to: 'glb' }, frame: 'source: doc.kml naming models/cube.dae' },
    { id: '3mf', title: '3MF cube, 20 mm, two base colours', source: 'cube-20mm.3mf', tool: '3mf-convert@1.0.0', params: { from: '3mf', to: 'glb' }, frame: 'source: millimetres, Z up, #808080 and #FF0000' },
    { id: 'ldr', title: 'LDraw box, parts library pinned', source: 'box.ldr', tool: 'ldraw-convert@1.0.0', params: ldr, more: { library: ['ldraw-library.zip'] }, frame: 'source: x 0..50, y -20..0, z -10..10 LDU, -Y up' },
    { id: 'arm', title: 'Collada robot arm with kinematics', source: 'robot-arm.dae', tool: 'dae-convert@1.0.0', params: { from: 'dae', to: 'glb' }, frame: 'source: <library_kinematics_models>, joints' },
    { id: '3ds', title: '3DS bracket', source: 'bracket.3ds', tool: '3ds-convert@1.0.0', params: { from: '3ds', to: 'glb' }, frame: 'source: metres, Z up' },
    { id: 'amf', title: 'AMF block', source: 'block.amf', tool: 'amf-convert@1.0.0', params: { from: 'amf', to: 'glb' }, frame: 'source: millimetres, Z up' },
    { id: 'wrl', title: 'VRML panel', source: 'panel.wrl', tool: 'wrl-convert@1.0.0', params: { from: 'wrl', to: 'glb' }, frame: 'source: metres, Y up, a Transform' },
    { id: 'md2', title: 'MD2 box, Z up', source: 'box.md2', tool: 'md2-convert@1.0.0', params: { from: 'md2', to: 'glb' }, frame: 'source: 1 × 0.6 × 0.4 m (x, y, z up), frame 0' },
    { id: 'lwo3', title: 'LWO3 panel', source: 'panel-lwo3.lwo', tool: 'lwo-convert@1.1.0', params: { from: 'lwo', to: 'glb' }, frame: 'source: LWO3 FORM, 4-byte sub-chunks' },
  ];
  const w: World = await openWorld(sources);
  const record: Line[] = [];
  const draw: Line[] = [];
  const before: Line[] = [];
  for (const c of cases) {
    const ran = await convertIn(w, c.tool, c.params, c.source, c.more ?? {});
    const mesh = output(ran, 'mesh');
    const glb = stored(w, mesh.sha256);
    if (ran.value.status !== 'done' || !glb) throw Error(`${c.id}: ${ran.text.slice(0, 2000)}`);
    const report = await validate(glb);
    const g = readGlb(glb);
    const box = bounds(worldPoints(g));
    const receipt = receiptOf(w, ran);
    record.push({
      ...c, status: ran.value.status, source_sha256: w.sources[c.source], mesh_sha256: mesh.sha256,
      validator: { errors: report.errors, warnings: report.messages.filter((m: Line) => m.severity === 1).length }, bounds: box,
      materials: (g.json.materials ?? []).map((m: Line, i: number) => ({ name: m.name, base: baseColors(g)[i]!.slice(0, 3).map((v) => Number(v.toFixed(4))) })),
      dropped: (receipt.dropped ?? []).map((d: Line) => d.name), vertices: worldPoints(g).length / 3,
    });
    const assetPath = join(WORK, `${c.id}.glb`);
    writeFileSync(assetPath, glb);
    const doc = join(WORK, `${c.id}.json`);
    writeFileSync(doc, JSON.stringify(sceneDoc(`evidence-1987-${c.id}`, mesh.sha256, box)));
    draw.push({ call: 'view3d', look: LOOK, doc, size: SIZE, fps: FPS, from: 0, frames: SECONDS * FPS, capture: 'every', targets: ['final'], assets: { [mesh.sha256]: assetPath }, imports: true });
    const sourcePath = join(WORK, `${c.id}-source`);
    writeFileSync(sourcePath, Buffer.from(sources.find((s) => s.name === c.source)!.bytes));
    const sourceDoc = join(WORK, `${c.id}-source.json`);
    writeFileSync(sourceDoc, JSON.stringify(sceneDoc(`evidence-1987-${c.id}-source`, w.sources[c.source]!, box)));
    before.push({ call: 'view3d', look: LOOK, doc: sourceDoc, size: [64, 64], frames: 1, capture: [0], targets: [], assets: { [w.sources[c.source]!]: sourcePath }, imports: true, receipt: true });
  }
  const failures = [
    { id: 'missing-part', source: 'parts.ldr', ran: await convertIn(w, 'ldraw-convert@1.0.0', ldr, 'parts.ldr', { library: ['ldraw-library.zip'] }) },
    { id: 'missing-image', source: 'brick-missing.kmz', ran: await convertIn(w, 'dae-convert@1.0.0', { from: 'kmz', to: 'glb' }, 'brick-missing.kmz') },
  ].map(({ id, source, ran }) => ({ id, source, status: ran.value.status, reason: String(ran.value.reason ?? '').slice(0, 400), mesh: output(ran, 'mesh').sha256 ?? null }));
  const refused = gpuRun(before, join(WORK, 'source-out'), ['--backend', 'noop']).map((reply, i) => ({ id: cases[i]!.id, codes: codesOf(reply), reply: JSON.stringify(reply).slice(0, 600) }));
  const drawn = gpuRun(draw, join(WORK, 'frames'));
  const frames = drawn.map((reply, i) => ({ id: cases[i]!.id, frames: (reply.frames as Line[]).map((f) => join(WORK, 'frames', `${f.final}.png`)) }));
  writeFileSync(join(WORK, 'record.json'), JSON.stringify({ record, failures, refused, frames }, null, 2));
}, 3_600_000);
