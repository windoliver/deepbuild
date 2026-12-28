import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { GlbWriter, axisAngle, readGlb, type Quat, type Vec3 } from '../../../tests/acceptance/1988/glb.ts';
import { SHOW_LOOK } from '../../../tests/acceptance/428/helpers.ts';
import { DOC, mode, runShow, scenario, seed, show } from '../../../tests/acceptance/427/helpers.ts';
import { boxVerts, buildGlb, channelsOf, merge, octahedronVerts, quat, type NodeSpec, type Track, type Vert } from '../../../tests/acceptance/526/evaluation/rig.ts';
import { LICENSE, frameAt, framesOf, runGpu, str, useBin, writeAsset, writeJson, type JsonObject } from '../../../tests/acceptance/526/gpu/helpers.ts';
import { JOINTS, body, jointIndex } from '../../../tests/acceptance/526-redraft-ac15/body.ts';
import { poseAt } from '../../../tests/acceptance/526-redraft-ac15/gait.ts';
import { keyTimes, strideAt } from '../../../tests/acceptance/526-redraft-ac15/person.ts';
import { STAGE } from '../../../tests/acceptance/526-redraft-ac15/stage.ts';
import { PATH_END, PATH_LENGTH, pathItem, placedAt, walkerGlb } from '../../../tests/acceptance/527/placements/walker.ts';
import { bendingArmDoc } from '../../../tests/acceptance/527/skeleton/helpers.ts';

const OUT = process.env['DEEP_527_OUT'] ?? '';
const SIZE: [number, number] = [1280, 720];
const FPS = 30;
const LAYER = 'alpha-main';
const gpu = useBin('deep-gpu');
const showBin = useBin('deep-show');

const withIds = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }]));
const camera = (position: Vec3, target: Vec3, fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.05, far: 90 } });
const material = (rgb: Vec3): JsonObject => ({ kind: 'material@1', params: { base_color: [...rgb, 1], roughness: 0.6 } });

function sceneOf(id: string, title: string, span: number, sha: string, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  return {
    format: 1, id, profile: 'scene', title, description: `${title}: #527's taste evidence.`, size: SIZE, camera: 'cam',
    requires: { modules: { scene3d: '^1' } },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } },
    transport: { span: `${span}s`, frame_rate: [FPS, 1] },
    assets: { rig: { sha256: sha, kind: 'mesh', license: LICENSE } },
    ...extra,
    items: withIds(items),
  };
}

const halved = ([x, y, z, w]: Quat): Quat => { const n = Math.hypot(x, y, z, 1 + w); return [x / n, y / n, z / n, (1 + w) / n]; };
const WAVE_S = 2.4;
const waveTimes = Array.from({ length: WAVE_S * FPS + 1 }, (_, k) => k / FPS);
const raised = axisAngle('Z', 95);
const forearmAt = (t: number): Quat => axisAngle('Z', 30 + 25 * Math.sin((2 * Math.PI * t) / 0.8));

function wavingPerson(): Buffer {
  const w = new GlbWriter();
  const { positions, normals, triangles, colors, joints, weights } = body();
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'), COLOR_0: w.accessor(colors, 'VEC3'),
    JOINTS_0: w.accessor(joints, 'VEC4', 5123), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const inverseBindMatrices = w.accessor(JOINTS.map(({ at: [x, y, z] }) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]), 'MAT4');
  w.json.nodes = [
    ...JOINTS.map(({ name, parent, at }) => {
      const from = parent === null ? [0, 0, 0] : JOINTS[jointIndex(parent)]!.at;
      const children = JOINTS.flatMap((j, k) => (j.parent === name ? [k] : []));
      return { name, translation: at.map((v, c) => v - from[c]!), ...(children.length ? { children } : {}) };
    }),
    { name: 'person', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, JOINTS.length] }];
  w.json.materials = [{ name: 'cloth and skin', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.8 } }];
  w.json.meshes = [{ name: 'person', primitives: [{ attributes, indices, material: 0, mode: 4 }] }];
  w.json.skins = [{ name: 'person', joints: JOINTS.map((_, i) => i), inverseBindMatrices, skeleton: 0 }];
  const poses = keyTimes.map((t) => poseAt(strideAt(t)));
  const walkInput = w.accessor(keyTimes.map((t) => [t]), 'SCALAR', 5126, true);
  const walk = [
    { input: walkInput, output: w.accessor(poses.map((p) => p.hips), 'VEC3'), interpolation: 'LINEAR' },
    ...JOINTS.map(({ name }) => ({ input: walkInput, output: w.accessor(poses.map((p) => p.turns[name]!), 'VEC4'), interpolation: 'LINEAR' })),
  ];
  const waveInput = w.accessor(waveTimes.map((t) => [t]), 'SCALAR', 5126, true);
  const waved: [string, (t: number) => Quat][] = [
    ['upper_arm_l', () => raised], ['shoulder_l', () => halved(raised)], ['forearm_l', forearmAt], ['elbow_l', (t) => halved(forearmAt(t))],
  ];
  const wave = waved.map(([, at]) => ({ input: waveInput, output: w.accessor(waveTimes.map((t) => at(t)), 'VEC4'), interpolation: 'LINEAR' }));
  w.json.animations = [
    { name: 'walk', samplers: walk, channels: walk.map((_, i) => ({ sampler: i, target: i === 0 ? { node: 0, path: 'translation' } : { node: i - 1, path: 'rotation' } })) },
    { name: 'wave', samplers: wave, channels: waved.map(([name], i) => ({ sampler: i, target: { node: jointIndex(name), path: 'rotation' } })) },
  ];
  w.json.asset = { version: '2.0', generator: 'deepbuild evidence 527: the measured walk with a wave' };
  return w.bytes();
}

const WALKER_NODES: NodeSpec[] = [
  { name: 'hips', t: [0, 0.9, 0] },
  { name: 'foot_l', parent: 'hips', t: [0.1, 0.026 - 0.9, 0] },
  { name: 'foot_r', parent: 'hips', t: [-0.1, 0.026 - 0.9, 0] },
];
function walkerWithLegs(): Buffer {
  const fixture = readGlb(walkerGlb());
  const names = (fixture.json.nodes as { name: string }[]).map((n) => n.name);
  const tracks = (clip: string): Track[] => channelsOf(fixture, clip).map((c) => ({ node: names[c.node]!, path: c.path as Track['path'], times: c.times, values: c.values }));
  const hips = (): [string, number][] => [['hips', 1]];
  const side = (x: number, foot: string): { verts: Vert[]; tris: number[] }[] => [
    boxVerts([x - 0.045, 0.06, -0.045], [x + 0.045, 0.86, 0.045], (c) => [[c[1] > 0.5 ? 'hips' : foot, 1]]),
    boxVerts([x - 0.05, 0.001, -0.07], [x + 0.05, 0.07, 0.17], () => [[foot, 1]]),
  ];
  return buildGlb({
    nodes: WALKER_NODES, joints: WALKER_NODES.map((n) => n.name),
    ...merge(
      boxVerts([-0.15, 0.84, -0.1], [0.15, 1.0, 0.1], hips), boxVerts([-0.16, 1.0, -0.08], [0.16, 1.42, 0.09], hips),
      boxVerts([-0.08, 1.46, -0.09], [0.08, 1.66, 0.1], hips), boxVerts([-0.03, 1.55, 0.1], [0.03, 1.59, 0.16], hips),
      ...side(0.1, 'foot_l'), ...side(-0.1, 'foot_r'),
    ),
    animations: { walk: tracks('walk'), stop: tracks('stop') },
  });
}

const ARM_NODES: NodeSpec[] = [
  { name: 'upper_arm', t: [0, 1, 0] },
  { name: 'forearm', parent: 'upper_arm', t: [0.375, 0, 0] },
  { name: 'hand', parent: 'forearm', t: [0.1875, -0.25, 0] },
];
function limb(from: Vec3, to: Vec3, half: number, joint: string): { verts: Vert[]; tris: number[] } {
  const d = to.map((v, k) => v - from[k]!) as Vec3;
  const len = Math.hypot(...d);
  const u = d.map((v) => v / len) as Vec3;
  const a: Vec3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const v = cross(u, a).map((x) => x / Math.hypot(...cross(u, a))) as Vec3;
  const w = cross(u, v);
  const box = boxVerts([0, -half, -half], [len, half, half], () => [[joint, 1]]);
  const place = (p: Vec3): Vec3 => [0, 1, 2].map((k) => from[k]! + p[0] * u[k]! + p[1] * v[k]! + p[2] * w[k]!) as Vec3;
  const turn = (n: Vec3): Vec3 => [0, 1, 2].map((k) => n[0] * u[k]! + n[1] * v[k]! + n[2] * w[k]!) as Vec3;
  return { verts: box.verts.map((x) => ({ p: place(x.p), n: turn(x.n), w: x.w })), tris: box.tris };
}
function reachingArm(): Buffer {
  const [shoulder, elbow, hand]: [Vec3, Vec3, Vec3] = [[0, 1, 0], [0.375, 1, 0], [0.5625, 0.75, 0]];
  return buildGlb({
    nodes: ARM_NODES, joints: ARM_NODES.map((n) => n.name),
    ...merge(limb(shoulder, elbow, 0.035, 'upper_arm'), limb(elbow, hand, 0.03, 'forearm'), octahedronVerts(elbow, 0.05, 'forearm'), octahedronVerts(hand, 0.045, 'hand'), octahedronVerts(shoulder, 0.06, 'upper_arm')),
    animations: {},
  });
}

interface Shot { name: string; doc: JsonObject; sha: string; path: string; frames: number }
function film(shot: Shot): string[] {
  const out = join(OUT, shot.name);
  mkdirSync(out, { recursive: true });
  const doc = writeJson(out, 'doc', shot.doc);
  const [reply] = runGpu(gpu(), out, [{ call: 'view3d', doc, look: SHOW_LOOK, size: SIZE, fps: FPS, frames: shot.frames, capture: 'every', targets: ['final'], assets: { [shot.sha]: shot.path } }]);
  const frames = framesOf(reply!, shot.name);
  return Array.from({ length: shot.frames }, (_, n) => {
    const hash = str(frameAt(frames, n, shot.name)['final'], `${shot.name} frame ${n}: final`);
    const name = join(out, `${String(n).padStart(4, '0')}.png`);
    writeFileSync(name, readFileSync(join(out, `${hash}.png`)));
    return name;
  });
}

const stage = (cam: JsonObject): Record<string, JsonObject> => ({ ...STAGE, cam });

const armBendingThenHeldGlb = (): Buffer => buildGlb({
  nodes: [
    { name: 'upper_arm' },
    { name: 'forearm', parent: 'upper_arm', t: [0.3, 0, 0] },
    { name: 'wrist', parent: 'forearm', t: [0.25, 0, 0] },
  ],
  joints: ['upper_arm', 'forearm', 'wrist'],
  ...octahedronVerts([0, 0, 0], 0.03, 'upper_arm'),
  animations: { bend: [{ node: 'forearm', path: 'rotation', times: [0, 1, 2], values: [quat([0, 0, 1], 0), quat([0, 0, 1], 90), quat([0, 0, 1], 90)] }] },
});

it('films the arm-only wave over the measured walk, the walk along the 6 m curve into the stop, and the reach2 pole sweep, and shoots the skeleton mode of the two-bone arm', () => {
  expect(OUT, 'DEEP_527_OUT names the folder the pictures go to').not.toBe('');
  mkdirSync(OUT, { recursive: true });

  const person = writeAsset(OUT, wavingPerson());
  const clipsOf = (...names: string[]): JsonObject => Object.fromEntries(names.map((n) => [n, { from_asset: { asset: 'rig', animation: n } }]));
  film({
    name: 'mask', sha: person.sha, path: person.path, frames: 3 * FPS,
    doc: sceneOf('mask-527', 'The measured walk with a wave placed on the left arm only', 3, person.sha, {
      ...stage(camera([2.6, 1.35, 3.3], [0.05, 1.0, 0], 60)),
      walker: { kind: 'mesh.asset@1', params: { sha256: person.sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    }, {
      clips: clipsOf('walk', 'wave'),
      placements: {
        walking: { clip: 'walk', slots: { item: 'walker' }, start: '0s', root: 'in_place' },
        waving: { clip: 'wave', slots: { item: 'walker' }, start: '0s', repeat: { count: 2, mode: 'wrap' }, only: ['upper_arm_l', 'shoulder_l'] },
      },
    }),
  });

  const walker = writeAsset(OUT, walkerWithLegs());
  const marks = Object.fromEntries(Array.from({ length: 25 }, (_, k) => {
    const { at } = placedAt((k * PATH_LENGTH) / 24);
    return [`path_${k}`, { kind: 'plate@1', params: { grid: [1, 1], size: [0.07, 0.07] }, at: { pos: [at[0], 0.003, at[2]] }, material: k === 24 ? 'end_mat' : 'path_mat' }];
  }));
  film({
    name: 'curve', sha: walker.sha, path: walker.path, frames: Math.round(5.2 * FPS),
    doc: sceneOf('curve-527', 'A walk along a 6 m curve into a stop', 5.2, walker.sha, {
      ...stage(camera([-3.4, 2.7, 8.6], [0.3, 0.55, 3.1], 60)),
      path_mat: material([0.85, 0.75, 0.2]), end_mat: material([0.8, 0.2, 0.15]),
      path: pathItem(), ...marks,
      walker: { kind: 'mesh.asset@1', params: { sha256: walker.sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    }, {
      clips: clipsOf('walk', 'stop'),
      placements: {
        walking: { clip: 'walk', slots: { item: 'walker' }, start: '0s', repeat: { count: 3, mode: 'wrap' }, root: { along: { curve: 'path' } } },
        stopping: { clip: 'stop', slots: { item: 'walker' }, start: '3s', root: { along: { curve: 'path' } } },
      },
    }),
  });
  console.log(`the path ends at ${JSON.stringify(PATH_END)}`);

  const arm = writeAsset(OUT, reachingArm());
  const SWEEP_S = 4;
  const poleKeys = Object.fromEntries(Array.from({ length: 33 }, (_, k) => {
    const phi = (2 * Math.PI * k) / 32;
    return [`k${k}`, { t: `${(SWEEP_S * k) / 32}s`, value: [0.25, 1 + 0.4 * Math.cos(phi), 0.4 * Math.sin(phi)], interp: 'linear' }];
  }));
  film({
    name: 'reach', sha: arm.sha, path: arm.path, frames: SWEEP_S * FPS,
    doc: sceneOf('reach-527', 'A two-bone reach whose pole circles the line from the shoulder to the target', SWEEP_S, arm.sha, {
      ...stage(camera([1.1, 1.75, 1.7], [0.28, 0.98, 0], 50)),
      pole_mat: material([0.9, 0.35, 0.1]), goal_mat: material([0.15, 0.65, 0.3]), torso_mat: material([0.45, 0.5, 0.6]),
      torso: { kind: 'mark.box@1', params: { size: [0.3, 0.6, 0.2] }, at: { pos: [-0.2, 0.85, 0] }, material: 'torso_mat' },
      goal: { kind: 'mark.box@1', params: { size: [0.06, 0.06, 0.06] }, at: { pos: [0.5, 1, 0] }, material: 'goal_mat' },
      hint: { kind: 'mark.box@1', params: { size: [0.05, 0.05, 0.05] }, at: { pos: [0.25, 1.4, 0] }, material: 'pole_mat' },
      arm: { kind: 'mesh.asset@1', params: { sha256: arm.sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    }, {
      channels: { sweep: { target: 'items/hint/at/pos', type: 'vec3', keys: poleKeys } },
      constraints: { reach: { owner: 'arm#upper_arm', kind: 'reach2', chain: ['arm#upper_arm', 'arm#forearm', 'arm#hand'], target: 'goal', pole: 'hint' } },
    }),
  });

  const evidence = join(OUT, 'skeleton');
  mkdirSync(evidence, { recursive: true });
  const doc = bendingArmDoc(seed(evidence, armBendingThenHeldGlb()));
  const big = { size: SIZE };
  const shots = ['0s', '0.5s', '1s'];
  const replies = runShow(showBin(), scenario(evidence, [show(doc), ...shots.map((t) => mode('skeleton', { t, ...big }))]));
  replies.slice(1).forEach((r, k) => {
    const sha = str((r['snapshots'] as JsonObject[])[0]!['sha256'], `skeleton ${shots[k]}: snapshot`);
    writeFileSync(join(evidence, `skeleton-${shots[k]}.png`), readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2))));
  });
  console.log(`pictures in ${OUT} for ${DOC}`);
}, 7_200_000);
