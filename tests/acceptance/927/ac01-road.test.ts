import { describe, expect, it } from 'vitest';
import { PER_STEP, RADIUS, REST_Y, WHEEL_NAMES, brake, kartOf, place, wheelPoses } from '../251/helpers.ts';
import { DOC, curveRow, geometryCall, meshRow, runShow, scenario, show as deepShow, useDir, useShow, type MeshRow } from '../441/helpers.ts';
import { LOOP, ROAD_ITEM, ROAD_SHAPE, TRACK, roadDrawn, roadScene } from './fixtures.ts';
import { AC, TIMEOUT, builtOf, builtShape, builtShapesCall, f32Bytes, physicsOn, prebuild, rayHit, rotate, u32Bytes, v3s, type JsonObject, type Tri, type V3 } from './helpers.ts';

prebuild();
const bin = useShow();
const dir = useDir();
const SAMPLES = Array.from({ length: 100 }, (_, k) => k / 100);
const STEPS = 300;

function drawnRoad(): { road: MeshRow; points: V3[]; tangents: V3[] } {
  const [, roadReply, loopReply] = runShow(bin(), scenario(dir(), [DOC.a], [
    deepShow(DOC.a, roadDrawn()),
    geometryCall(DOC.a, [ROAD_ITEM]),
    geometryCall(DOC.a, [LOOP], SAMPLES),
  ]));
  const loop = curveRow(loopReply!, LOOP, 'geometry of the loop');
  return { road: meshRow(roadReply!, ROAD_ITEM, 'geometry of the road'), points: loop.at.map((a) => a.point), tangents: loop.at.map((a) => a.tangent) };
}

const trianglesOf = (indices: number[]): Tri[] => Array.from({ length: indices.length / 3 }, (_, k) => [indices[3 * k]!, indices[3 * k + 1]!, indices[3 * k + 2]!]);

describe(`${AC[1]} a mesh shape built from a road swept along a closed curve is the drawn road, and a car rests on it`, () => {
  it(`${AC[1]} mesh {from: {item: road}} builds the road's evaluated vertices and triangles byte for byte`, () => {
    const { road } = drawnRoad();
    const [reply] = physicsOn([builtShapesCall(roadScene())]);
    const shape = builtShape(builtOf(reply, 'the road world'), ROAD_SHAPE, 'mesh', 'the road world');
    const vertices = v3s(shape['vertices'], 'the built road\'s vertices');
    const triangles = v3s(shape['triangles'], 'the built road\'s triangles');
    expect(vertices.length, 'the built road has the drawn road\'s vertex count').toBe(road.positions.length);
    expect(f32Bytes(vertices.flat()).equals(f32Bytes(road.positions.flat())), 'the built road\'s vertices are the drawn road\'s, as f32 bytes').toBe(true);
    expect(u32Bytes(triangles.flat()).equals(u32Bytes(road.indices)), 'the built road\'s triangles are the drawn road\'s indices, byte for byte').toBe(true);
  }, TIMEOUT);

  it(`${AC[1]} #251's car set down at 100 points along the road rests with every wheel's contact within 1 mm of the drawn surface under it`, () => {
    const { road, points, tangents } = drawnRoad();
    expect(points.length, 'the loop answers a point at each of the 100 samples').toBe(100);
    const tris = trianglesOf(road.indices);
    const s = roadScene();
    const calls: JsonObject[] = points.map((p, k) => {
      const yaw = (Math.atan2(tangents[k]![0], tangents[k]![2]) * 180) / Math.PI;
      return { call: 'bake', scene: s.scene, world: TRACK, track: [place(0, [p[0], p[1] + REST_Y + 0.05, p[2]], [0, yaw, 0]), brake(0, 4000)], steps: STEPS, frame_rate: PER_STEP, read: ['kart'] };
    });
    const replies = physicsOn(calls);
    const off: string[] = [];
    replies.forEach((reply, k) => {
      const what = `the car set down at u = ${SAMPLES[k]}`;
      const kartState = kartOf(reply, STEPS + 1, what)[STEPS]!;
      const wheels = wheelPoses(reply, STEPS + 1, what);
      if (Math.hypot(...kartState.linear) > 0.05) off.push(`${what}: still moving at ${Math.hypot(...kartState.linear).toFixed(4)} m/s`);
      const down = rotate(kartState.rot, [0, -1, 0]);
      for (const n of WHEEL_NAMES) {
        const hub = wheels[n][STEPS]!.pos;
        const t = rayHit(hub, down, road.positions, tris);
        if (t === null) off.push(`${what}: wheel ${n} has no drawn surface under it (hub ${show3(hub)})`);
        else if (Math.abs(t - RADIUS) > 0.001) off.push(`${what}: wheel ${n}'s contact is ${(Math.abs(t - RADIUS) * 1000).toFixed(3)} mm from the drawn surface`);
      }
    });
    expect(off, 'every wheel rests within 1 mm of the drawn road').toEqual([]);
  }, TIMEOUT);
});

const show3 = (p: readonly number[]): string => `(${p.map((x) => x.toFixed(4)).join(', ')})`;
