import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bones, hulls } from '../packages/jobs/asset-tools/check/mesh.mjs';
import { boneMap } from '../packages/jobs/asset-tools/mesh/bones.mjs';
import { convex } from '../packages/jobs/asset-tools/mesh/convex.mjs';
import { readAccessor, readGlb, Refused, worldMatrices } from '../packages/jobs/asset-tools/mesh/gltf.mjs';
import { REQUIRED } from '../packages/jobs/asset-tools/mesh/humanoid.mjs';
import { rotate } from '../packages/jobs/asset-tools/mesh/quat.mjs';
import { retarget } from '../packages/jobs/asset-tools/mesh/retarget.mjs';

const fixture = (name) => readFileSync(new URL(`../packages/jobs/asset-tools/fixtures/${name}`, import.meta.url));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const HUMANOID = { profiles: ['humanoid'], require: REQUIRED };
const walker = fixture('walker.glb');
const small = fixture('small.glb');
const mapOf = (glb) => boneMap(HUMANOID, glb).bone_map;

function clipRun(root) {
  const params = { from: { asset: sha(walker), animation: 'walk' }, to: sha(small), profile: 'humanoid', root };
  const { clip } = retarget(params, { from: walker, to: small, from_map: mapOf(walker), to_map: mapOf(small) });
  const glb = readGlb(clip);
  const anim = glb.json.animations[0];
  const track = (name, path) => {
    const c = anim.channels.find((ch) => glb.json.nodes[ch.target.node].name === name && ch.target.path === path);
    const { values, width } = readAccessor(glb, anim.samplers[c.sampler].output);
    return Array.from({ length: values.length / width }, (_, k) => Array.from(values.subarray(k * width, (k + 1) * width)));
  };
  return { glb, track };
}

function boneDirection(glb, frame, track, upper, lower) {
  const json = structuredClone(glb.json);
  const at = (name) => json.nodes.findIndex((n) => n.name === name);
  json.nodes[at(upper)].rotation = track(upper, 'rotation')[frame];
  const world = worldMatrices(json);
  const [a, b] = [world.get(at(upper)), world.get(at(lower))];
  const d = [b[12] - a[12], b[13] - a[13], b[14] - a[14]];
  const n = Math.hypot(...d);
  return d.map((v) => v / n);
}

test('bone_map maps a mixamo skeleton onto the humanoid profile by name', () => {
  const map = JSON.parse(mapOf(small).toString('utf8'));
  assert.equal(map.asset, sha(small));
  assert.deepEqual(map.bones.upper_leg_l, { node: readGlb(small).json.nodes.findIndex((n) => n.name === 'mixamorig:LeftUpLeg'), name: 'mixamorig:LeftUpLeg' });
  assert.deepEqual(bones(HUMANOID, small, mapOf(small)), []);
});

test('bone_map fails naming the required bone the skeleton lacks', () => {
  assert.throws(() => boneMap({ profiles: ['humanoid'], require: [...REQUIRED, 'toes_l'] }, small), (e) => e instanceof Refused && /required bone toes_l$/.test(e.message));
});

test('retarget fails naming the required bone the target map lacks', () => {
  const map = JSON.parse(mapOf(small).toString('utf8'));
  delete map.bones.foot_r;
  const params = { from: { asset: sha(walker), animation: 'walk' }, to: sha(small), profile: 'humanoid', root: 'scale_by_hips' };
  assert.throws(() => retarget(params, { from: walker, to: small, from_map: mapOf(walker), to_map: Buffer.from(JSON.stringify(map)) }), (e) => e instanceof Refused && /foot_r/.test(e.message));
});

test('retarget swings the target leg by the source leg rotation relative to its rest', () => {
  const { glb, track } = clipRun('scale_by_hips');
  const leg = (frame) => boneDirection(glb, frame, track, 'mixamorig:LeftUpLeg', 'mixamorig:LeftLeg');
  assert.deepEqual(leg(0).map((v) => +v.toFixed(6)), [0, -1, 0]);
  const want = rotate([Math.sin(0.3), 0, 0, Math.cos(0.3)], [0, -1, 0]);
  leg(1).forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-5, `leg direction ${leg(1)} is not ${want}`));
});

test('retarget carries a T-pose arm raise onto an A-pose arm through the reference pose, keeping the arm its own rest angle', () => {
  const { glb, track } = clipRun('scale_by_hips');
  const arm = (frame) => boneDirection(glb, frame, track, 'mixamorig:LeftArm', 'mixamorig:LeftForeArm');
  const rest = [0.15, -0.25, 0].map((v) => v / Math.hypot(0.15, 0.25));
  arm(0).forEach((v, i) => assert.ok(Math.abs(v - rest[i]) < 1e-5, `rest arm ${arm(0)}`));
  const turned = Math.acos(arm(1).reduce((s, v, i) => s + v * rest[i], 0));
  assert.ok(Math.abs(turned - 0.8) < 1e-4, `the arm turned ${turned} rad from its rest, not 0.8`);
  assert.ok(Math.abs(arm(1)[2] + Math.sin(0.8)) < 1e-4, `the arm swung to ${arm(1)}, not forward by sin 0.8`);
});

test('retarget scales root travel by the ratio of hip heights, and keep leaves it', () => {
  const scaled = clipRun('scale_by_hips').track('mixamorig:Hips', 'translation');
  const kept = clipRun('keep').track('mixamorig:Hips', 'translation');
  assert.deepEqual(scaled.map((p) => p.map((v) => +v.toFixed(6))), [[0, 0.5, 0], [0, 0.5, 0.25], [0, 0.5, 0.5]]);
  assert.deepEqual(kept.map((p) => p.map((v) => +v.toFixed(6))), [[0, 0.5, 0], [0, 0.5, 0.5], [0, 0.5, 1]]);
});

test('convex splits an L of three cubes into hulls within max_points that its check passes', async () => {
  const params = { max_hulls: 4, max_points: 32, threshold: 0.05 };
  const { shapes } = await convex(params, fixture('l-shape.glb'));
  const { shapes: list } = JSON.parse(shapes.toString('utf8'));
  assert.ok(list.length >= 2 && list.length <= 4, `${list.length} hulls`);
  assert.ok(list.every((s) => s.points.length >= 4 && s.points.length <= 32));
  assert.deepEqual(hulls(params, shapes), []);
  assert.match(hulls({ ...params, max_points: 6 }, shapes)[0], /hull 0 has \d+ points, outside 4 to max_points 6/);
});
