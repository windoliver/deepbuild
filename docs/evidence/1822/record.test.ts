import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { it } from 'vitest';
import {
  REPO, appShowing, capturedFrames, cleanUpAfterTheFile, deepShow, hubShowing, input, playheadAt, presentationOf, renderBackOf,
  screenScale, stopHub, underTheGpuLease, useApp, type JsonObject, type Size,
} from '../../../tests/acceptance/3517/helpers.ts';
import { claimId, docId, reqId, rowOf, run as runShow, scenarioOf, verdict } from '../../../tests/acceptance/1938/helpers.ts';
import { boneMapByTool, evidenceWith, readProfile, sha256 } from '../../../tests/acceptance/1822/helpers.ts';
import { FOREARM, forearmDeg, humanoidGlb, keyTimes } from '../../../tests/acceptance/1822/rig.ts';
import { applyPoint, boxVerts, buildGlb, channelsOf, merge, quat, readGlb, worldsAt, type NodeSpec, type Q, type Track, type V3 } from '../../../tests/acceptance/526/evaluation/rig.ts';

const app = useApp();
cleanUpAfterTheFile();

const WORK = join(tmpdir(), 'deep-1822-evidence');
const MAIN_SHOW = process.env['DEEP_1822_MAIN_SHOW'] ?? '';
const LIMITS = 'animation.limits';
const DOC = '01JB1822E00000000000000001';
const CLOSE_DOC = '01JB1822E00000000000000002';
const WIDE = { projection: 'perspective', position: [4.3, 1.45, 1.1], target: [0, 0.92, -0.05], fov: 50, near: 0.05, far: 100 };
const CLOSE = { projection: 'perspective', position: [2.35, 1.45, -0.35], target: [0.05, 1.33, -0.75], fov: 44, near: 0.05, far: 100 };
const SIZE: Size = [960, 540];
const RUN_MS = 16_500;
const FPS = 12;
const PLAYS_AT_MS = [1_000];
const RATE = 0.25;
const STILLS = ['0.40s', '0.50s', '0.60s'];
const HANG_DEG = 84;
const ARM_SWING_DEG = [15, 0, -15, 0, 15];
const TORSO: Record<string, [number, number, number, number]> = {
  hips: [0.125, 0.88, 1.1, 0.095], spine: [0.105, 1.09, 1.27, 0.085], chest: [0.12, 1.26, 1.41, 0.095],
  upper_chest: [0.125, 1.4, 1.535, 0.1], neck: [0.04, 1.52, 1.63, 0.04], head: [0.085, 1.61, 1.85, 0.1],
};
const LIMBS: Record<string, [string, number]> = {
  shoulder: ['upper_arm', 0.045], upper_arm: ['lower_arm', 0.048], lower_arm: ['hand', 0.04], upper_leg: ['lower_leg', 0.068], lower_leg: ['foot', 0.052],
};
const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by #1822 evidence' };
const LAYER = { id: 'alpha-main', writer: 'agent:thread-alpha' };

interface GltfNode { name: string; translation?: V3; children?: number[]; mesh?: number }

const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

function shapeOf(name: string, at: (bone: string) => V3): [V3, V3] {
  const torso = TORSO[name];
  if (torso) {
    const [w, lo, hi, d] = torso;
    return [[-w, lo, -d], [w, hi, d]];
  }
  const cut = name.lastIndexOf('_');
  const [part, side] = [name.slice(0, cut), name.slice(cut + 1)];
  const p = at(name);
  const limb = LIMBS[part];
  if (limb) {
    const [toward, r] = limb;
    const q = at(`${toward}_${side}`);
    return [[0, 1, 2].map((k) => Math.min(p[k]!, q[k]!) - r) as V3, [0, 1, 2].map((k) => Math.max(p[k]!, q[k]!) + r) as V3];
  }
  const x = p[0];
  if (part === 'hand') return [[Math.min(x, x + 0.1 * Math.sign(x)), p[1] - 0.02, -0.045], [Math.max(x, x + 0.1 * Math.sign(x)), p[1] + 0.02, 0.045]];
  if (part === 'foot') return [[x - 0.045, 0, -0.06], [x + 0.045, p[1] + 0.03, 0.13]];
  return [[x - 0.042, 0, 0.13], [x + 0.042, 0.04, 0.2]];
}

function mannequin(source: Buffer): Buffer {
  const g = readGlb(source);
  const nodes = g.json.nodes as GltfNode[];
  const bone = (i: number): boolean => nodes[i]!.mesh === undefined;
  const parent = new Map<number, number>();
  nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)));
  const rest = (i: number): V3 => {
    const t = nodes[i]!.translation ?? [0, 0, 0];
    const p = parent.get(i);
    if (p === undefined) return t;
    const up = rest(p);
    return [up[0] + t[0], up[1] + t[1], up[2] + t[2]];
  };
  const index = new Map(nodes.map((n, i) => [n.name, i]));
  const at = (name: string): V3 => rest(index.get(name)!);
  const specs: NodeSpec[] = nodes.flatMap((n, i) => (bone(i) ? [{ name: n.name, ...(parent.has(i) ? { parent: nodes[parent.get(i)!]!.name } : {}), t: n.translation ?? [0, 0, 0] }] : []));
  const joints = ((g.json.skins as { joints: number[] }[])[0]!.joints).map((i) => nodes[i]!.name);
  const parts = joints.map((name) => {
    const [lo, hi] = shapeOf(name, at);
    return boxVerts(lo, hi, () => [[name, 1]]);
  });
  const walk = channelsOf(g, 'walk');
  const times = walk.find((c) => c.node === index.get('upper_arm_l'))!.times;
  const hung = (side: 'l' | 'r'): Track => ({
    node: `upper_arm_${side}`, path: 'rotation', times,
    values: ARM_SWING_DEG.map((d) => qmul(quat([1, 0, 0], side === 'l' ? d : -d), quat([0, 0, 1], side === 'l' ? -HANG_DEG : HANG_DEG))),
  });
  const lowest = (t: number): number => {
    const worlds = worldsAt(g, walk, t);
    return Math.min(...['l', 'r'].flatMap((s) => [applyPoint(worlds.get(index.get(`foot_${s}`)!)!, [0, -at(`foot_${s}`)[1], 0])[1], applyPoint(worlds.get(index.get(`toes_${s}`)!)!, [0, -at(`toes_${s}`)[1], 0])[1]]));
  };
  const hips = at('hips');
  const dipping: Track = { node: 'hips', path: 'translation', times, values: times.map((t) => [hips[0], hips[1] - lowest(t), hips[2]]) };
  const clip = (name: string): Track[] => [
    ...channelsOf(g, name).filter((c) => !['upper_arm_l', 'upper_arm_r'].includes(nodes[c.node]!.name)).map((c) => ({
      node: nodes[c.node]!.name, path: c.path as Track['path'], times: c.times, values: c.values, interpolation: c.interpolation as NonNullable<Track['interpolation']>,
    })),
    hung('l'), hung('r'), dipping,
  ];
  return buildGlb({ nodes: specs, joints, ...merge(...parts), animations: { walk: clip('walk'), walk_bent: clip('walk_bent') } });
}

function walks(sha: string, layered: boolean, camera: JsonObject = WIDE, awake = false): JsonObject {
  const items: JsonObject = {
    cam: { kind: 'camera@1', params: camera },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.5, 0.85, 1], low: [0.75, 0.82, 0.9, 1], ambient_top: [0.55, 0.62, 0.75], ambient_low: [0.3, 0.32, 0.25] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, shadow: true }, at: { rot: [-45, 40, 0] } },
    stage: { kind: 'material@1', params: { base_color: [0.62, 0.6, 0.56, 1], roughness: 1 } },
    clay: { kind: 'material@1', params: { base_color: [0.74, 0.55, 0.4, 1], roughness: 0.8 } },
    floor: { kind: 'mark.box@1', params: { size: [3, 0.02, 3.6] }, at: { pos: [0, -0.01, 0] }, material: 'stage' },
    walker: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0.75] }, material: 'clay' },
    bent: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, -0.75] }, material: 'clay' },
  };
  let n = 0;
  const ordered = Object.fromEntries(Object.entries(items).map(([id, item]) => [id, { id, name: id, order: `a${String(n++).padStart(3, '0')}`, ...(layered ? { layer: LAYER.id } : {}), ...(item as JsonObject) }]));
  return {
    format: 1, profile: 'scene', title: 'A walk and the same walk with its left forearm bent past the elbow',
    description: 'Two mapped humanoids: the walk, and the walk whose left forearm bends 10 degrees past the profile\'s elbow range at 0.5 s, between keys at 0.4 and 0.6 s: #1822 evidence.',
    size: [640, 360], camera: 'cam', transport: { span: '1.2s', frame_rate: [30, 1], ...(awake ? { loop: 'wrap' } : {}) }, requires: { modules: { scene3d: '^1' } },
    ...(layered ? { layers: { [LAYER.id]: { writer: LAYER.writer, title: 'Main', order: 'a0' } } } : {}),
    assets: { rig: { sha256: sha, kind: 'mesh', license: LICENSE } },
    clips: { walk: { from_asset: { asset: 'rig', animation: 'walk' } }, walk_bent: { from_asset: { asset: 'rig', animation: 'walk_bent' } } },
    placements: { 'walker-walk': { clip: 'walk', slots: { item: 'walker' }, start: '0s', order: 'a0' }, 'bent-walk_bent': { clip: 'walk_bent', slots: { item: 'bent' }, start: '0s', order: 'a1' } },
    ...(awake ? { drivers: { awake: { target: 'items/floor/at/pos/1', expr: '-0.01 + 0 * t', vars: { t: 'time' } } } } : {}),
    items: ordered,
  };
}

function judged(bin: string, glb: Buffer, map: Buffer, planted?: string): JsonObject {
  const from = sha256(map);
  const reqs: Record<string, string> = { walker: reqId(1), bent: reqId(2) };
  const claim = claimId(1);
  const claims = { [claim]: { session: 'sess-alpha', deliverables: [docId(1)], requirements: Object.entries(reqs).map(([item, id]) => ({ id, check: { kind: LIMITS, item, from } })) } };
  const scenario = scenarioOf(evidenceWith(glb, map), { [docId(1)]: walks(sha256(glb), true) }, claims, [verdict(claim)], planted ? { planted } : {});
  const [v] = runShow(bin, scenario);
  const rows: JsonObject = {};
  for (const [item, id] of Object.entries(reqs)) {
    try {
      const row = rowOf(v!, id, `${LIMITS} on ${item}`);
      rows[item] = { result: row.result, raised: row.issues.filter((i) => i.code === LIMITS).map((i) => i.raw['actual'] ?? null), blocked: row.blocked };
    } catch (e) {
      rows[item] = { result: 'no row', said: String(e instanceof Error ? e.message : e).slice(0, 600), verdict: JSON.stringify(v).slice(0, 1200) };
    }
  }
  return { bin, planted: planted ?? null, rows };
}

const WINDOWS_TOOL = join(WORK, 'windows');
function appChildPid(): number | undefined {
  const ps = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8' });
  const line = ps.stdout.split('\n').map((l) => l.trim().split(/\s+/)).find((p) => Number(p[1]) === process.pid && (p[2] ?? '').endsWith('/deep-app'));
  return line ? Number(line[0]) : undefined;
}
async function screenshotWhileRunning(file: string): Promise<string> {
  const deadline = Date.now() + 120_000;
  let pid: number | undefined;
  while ((pid = appChildPid()) === undefined && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
  if (pid === undefined) return 'no deep-app child process appeared';
  await new Promise((r) => setTimeout(r, 9_000));
  const id = spawnSync(WINDOWS_TOOL, [String(pid)], { encoding: 'utf8' }).stdout.trim();
  if (id === '') return `process ${pid} has no window on screen`;
  const shot = spawnSync('screencapture', ['-x', '-o', `-l${id}`, file], { encoding: 'utf8' });
  return shot.status === 0 ? '' : `screencapture exited ${shot.status}: ${shot.stderr}`;
}

const BACK: Size = [1280, 720];
const STEP_S = 0.02;
const screenLocked = (): boolean => /CGSSessionScreenIsLocked<\/key>\s*<true/.test(spawnSync('ioreg', ['-n', 'Root', '-d1', '-a'], { encoding: 'utf8' }).stdout);
const at = (s: number): string => `${s.toFixed(2)}s`;
const mainCommit = (): string | null => (existsSync(join(dirname(MAIN_SHOW), 'commit')) ? readFileSync(join(dirname(MAIN_SHOW), 'commit'), 'utf8').trim() : null);

async function prepared(): Promise<{ glb: Buffer; map: Buffer; file: string; close: string; profileKey: string }> {
  const profile = readProfile();
  const glb = mannequin(humanoidGlb(profile.limits[FOREARM]!.swing[1]));
  const map = await boneMapByTool(glb);
  writeFileSync(join(WORK, 'walks.glb'), glb);
  writeFileSync(join(WORK, 'walks.bone_map.json'), map);
  const file = join(WORK, 'walks.json');
  writeFileSync(file, `${JSON.stringify(walks(sha256(glb), false), null, 1)}\n`);
  const close = join(WORK, 'walks-close.json');
  writeFileSync(close, `${JSON.stringify(walks(sha256(glb), false, CLOSE), null, 1)}\n`);
  return { glb, map, file, close, profileKey: profile.key };
}

it('draws the walk and the same walk bent past the elbow through render-back at every 0.02 s, with animation.limits on them at this head, on main and planted', async (ctx) => {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(join(WORK, 'back'), { recursive: true });
  const { glb, map, file, close, profileKey } = await prepared();
  const head = judged(join(REPO, 'target/debug/deep-show'), glb, map);
  const planted = judged(join(REPO, 'target/debug/deep-show'), glb, map, 'limits_keys_only');
  const main = existsSync(MAIN_SHOW) ? judged(MAIN_SHOW, glb, map) : { bin: MAIN_SHOW, rows: {}, said: 'no main deep-show given' };
  const angles = Array.from({ length: 121 }, (_, k) => ({ t: k / 100, deg: forearmDeg(glb, 'walk_bent', k / 100) }));
  await underTheGpuLease(ctx, async () => {
    const hub = await hubShowing([{ doc: DOC, panel: 'p0', rect: [0, 0, SIZE[0], SIZE[1]] }, { doc: CLOSE_DOC, panel: 'p1', rect: [SIZE[0], 0, SIZE[0], SIZE[1]] }], [glb]);
    const frames: { t: number; file: string; close: string; sha256: string; deg: number }[] = [];
    for (let k = 0; k * STEP_S <= 1.2 + 1e-9; k++) {
      const t = at(k * STEP_S);
      const back = renderBackOf(hub, await deepShow(hub, DOC, file, { t, size: BACK }), BACK, `the walks at ${t}`);
      const near = renderBackOf(hub, await deepShow(hub, CLOSE_DOC, close, { t, size: BACK }), BACK, `the bent elbow at ${t}`);
      const out = join(WORK, 'back', `back-${String(k).padStart(3, '0')}.png`);
      const nearOut = join(WORK, 'back', `close-${String(k).padStart(3, '0')}.png`);
      writeFileSync(out, back.bytes);
      writeFileSync(nearOut, near.bytes);
      frames.push({ t: k * STEP_S, file: out, close: nearOut, sha256: sha256(back.bytes), deg: forearmDeg(glb, 'walk_bent', k * STEP_S) });
    }
    await stopHub(hub);
    const record = {
      glb: sha256(glb), map: sha256(map), profile: profileKey, keys: keyTimes(glb, 'walk_bent'), angles, size: BACK,
      verdicts: { head, planted, main }, mainCommit: mainCommit(), stills: STILLS.map((t) => frames.find((f) => at(f.t) === t)), frames,
    };
    writeFileSync(join(WORK, 'record.json'), `${JSON.stringify(record, null, 1)}\n`);
  });
}, 3_600_000);

it('records the app window playing the same document at a quarter of its rate, three times', async (ctx) => {
  if (screenLocked()) ctx.skip('BLOCKED: the screen is locked, so the app window draws nothing');
  mkdirSync(join(WORK, 'frames'), { recursive: true });
  const built = spawnSync('swiftc', ['-O', '-o', WINDOWS_TOOL, join(REPO, 'docs/evidence/3807/window.swift')], { encoding: 'utf8' });
  if (built.status !== 0) throw new Error(`window.swift didn't build: ${built.stderr.slice(0, 400)}`);
  const { glb } = await prepared();
  const file = join(WORK, 'walks-awake.json');
  writeFileSync(file, `${JSON.stringify(walks(sha256(glb), false, WIDE, true), null, 1)}\n`);
  await underTheGpuLease(ctx, async () => {
    const scale = await screenScale(ctx, app());
    const hub = await hubShowing([{ doc: DOC, panel: 'p0', rect: [0, 0, SIZE[0], SIZE[1]] }], [glb]);
    await deepShow(hub, DOC, file);
    const shown = await presentationOf(hub, DOC);
    const replies = [{ atMs: 500, reply: await input(hub, 'p0', { type: 'control', control: 'rate', value: RATE }) }];
    for (const atMs of PLAYS_AT_MS) {
      replies.push({ atMs, reply: await playheadAt(hub, 'p0', 0) });
      replies.push({ atMs, reply: await input(hub, 'p0', { type: 'control', control: 'playhead', value: null }) });
    }
    await stopHub(hub);
    const screenshot = join(WORK, 'screen.png');
    const shooting = screenshotWhileRunning(screenshot);
    const captureMs = Array.from({ length: Math.floor(((RUN_MS - 1_300) * FPS) / 1000) }, (_, k) => 900 + (k * 1000) / FPS);
    const report = await appShowing(ctx, app(), { hub, window: SIZE, runMs: RUN_MS, revisions: [{ doc: '', presented: shown.presented, rev: 0, rect: [0, 0, 0, 0], layer: '' }], replies, captureMs });
    const why = await shooting;
    const frames = capturedFrames(report).map((f, k) => {
      const out = join(WORK, 'frames', `window-${String(k).padStart(4, '0')}.png`);
      copyFileSync(f.capture!, out);
      return { atMs: f.atMs, file: out, t: f.slots[0]?.t ?? null };
    });
    const window = { scale, rate: RATE, playsAtMs: PLAYS_AT_MS, replies, frames, screenshot: why === '' ? screenshot : null, screenshotWhy: why };
    writeFileSync(join(WORK, 'window.json'), `${JSON.stringify(window, null, 1)}\n`);
  });
}, 3_600_000);
