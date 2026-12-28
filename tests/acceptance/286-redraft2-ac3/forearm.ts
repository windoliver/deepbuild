import {
  DARK_SKY, aboutZ, axisAngle, f32, frameOf, gap, localOf, material, matrixOf, mm, operator, ortho, orthoPixel, patch, playedDoc, positionsOf, readLinear, skinnedGlb, step, unit,
  valueOf, vec3, type JsonObject, type V3, type Vec3,
} from './helpers.ts';

export const ARM = 'arm';
const CLIP = 'bend';
const SPAN_S = 3;
export const POSES = [{ t: 0, degrees: 0 }, { t: 1, degrees: 45 }, { t: 2, degrees: 90 }] as const;
const KEYS = { times: [...POSES.map((p) => p.t), SPAN_S], rotations: [...POSES.map((p) => p.degrees), 90].map((d) => axisAngle('Z', d)) };

const ELBOW_Y = -0.28;
const TOP_Y = 0.05;
const RING = 0.005;
const RINGS = 142;
const AROUND = 64;
const OUTLINE: [number, number, number][] = [
  [0.05, 0.002, 0.002], [0.045, 0.02, 0.02], [0.03, 0.038, 0.038], [0, 0.05, 0.048], [-0.12, 0.046, 0.046], [-0.28, 0.038, 0.039], [-0.34, 0.042, 0.041],
  [-0.5, 0.027, 0.023], [-0.56, 0.038, 0.017], [-0.62, 0.03, 0.014], [-0.65, 0.016, 0.009], [-0.66, 0.002, 0.002],
];
const ease = (x: number): number => { const s = Math.min(1, Math.max(0, x)); return s * s * (3 - 2 * s); };
function radiiAt(y: number): [number, number] {
  const below = OUTLINE.findIndex(([at]) => at < y);
  const k = below < 0 ? OUTLINE.length - 2 : Math.max(0, below - 1);
  const [from, to] = [OUTLINE[k]!, OUTLINE[k + 1]!];
  const s = ease((from[0] - y) / (from[0] - to[0]));
  return [from[1] + (to[1] - from[1]) * s, from[2] + (to[2] - from[2]) * s];
}
const skinAt = (y: number, angle: number): Vec3 => { const [across, deep] = radiiAt(y); return [across * Math.cos(angle), y, deep * Math.sin(angle)]; };
function outwardAt(p: Vec3): Vec3 {
  const [across, deep] = radiiAt(p[1]);
  const [cos, sin] = [p[0] / across, p[2] / deep];
  const [above, below] = [radiiAt(p[1] + 1e-4), radiiAt(p[1] - 1e-4)];
  const slope = (cos * cos * (above[0] - below[0]) / across + sin * sin * (above[1] - below[1]) / deep) / 2e-4;
  return unit([cos / across, -slope, sin / deep]);
}

const surface = patch((u, v) => skinAt(TOP_Y - u * RINGS * RING, v * 2 * Math.PI), RINGS, AROUND, outwardAt);
const bent = surface.positions.map((p) => ease((ELBOW_Y + 0.05 - p[1]) / 0.1));
export const armGlb = skinnedGlb(
  [{ name: 'upper_arm', at: [0, 0, 0], children: [1] }, { name: 'forearm', at: [0, ELBOW_Y, 0] }],
  [{ name: 'skin', ...surface, joints: bent.map((w) => [0, w > 0 ? 1 : 0, 0, 0]), weights: bent.map((w) => [1 - w, w, 0, 0]) }],
  CLIP, [{ joint: 1, ...KEYS }],
);

const DISC_M = 0.02;
const DISC_Y = -0.4;
export const DISC_CENTRE: Vec3 = skinAt(DISC_Y, Math.PI / 2);
const MARGIN_M = 0.002;
const FROM_ELBOW: [number, number] = [0.06, 0.22];
interface Mark { vertex: number; bind: Vec3; distance: number; inside: boolean }
export const MARKS: Mark[] = surface.positions
  .map((bind, vertex) => ({ vertex, bind, distance: gap(bind, DISC_CENTRE), inside: gap(bind, DISC_CENTRE) < DISC_M }))
  .filter((m) => ELBOW_Y - m.bind[1] >= FROM_ELBOW[0] && ELBOW_Y - m.bind[1] <= FROM_ELBOW[1] && surface.normals[m.vertex]![2] > 0.5 && Math.abs(m.distance - DISC_M) > MARGIN_M)
  .sort((a, b) => a.distance - b.distance);
export const CENTRE_VERTEX = MARKS[0]!.vertex;

export const DISC_COLOR: V3 = [0.9, 0.05, 0.05];
export const PLAIN_COLOR: V3 = [0.05, 0.6, 0.05];
export function discOperator(disc: V3, plain: V3): JsonObject {
  return operator('Paints a disc on the skin wherever the bind position lies within 2 cm of a point on the forearm.', {
    centre: vec3(DISC_CENTRE), radius: f32(DISC_M), away: step('distance@1', { a: 'bind_p', b: 'centre' }), near: step('lt@1', { a: 'away', b: 'radius' }),
    disc: vec3(disc), plain: vec3(plain), c: step('select@1', { f: 'plain', t: 'disc', cond: 'near' }),
  }, { base_color: 'c' }, { vertex_space: 'bind', inputs: { bind_p: { type: 'vec3', from: { bind: 'position' }, range: [-1, 1] } } });
}

export const FLAT_SIZE: [number, number] = [800, 800];
const VIEW_TARGET: V3 = [0.12, -0.33, 0];
const VIEW_WIDTH = 0.8;
export function flatArmDoc(sha: string, painted: JsonObject | null): JsonObject {
  return playedDoc({
    title: 'An arm that bends at the elbow, a disc painted on its forearm', item: ARM, sha, clip: CLIP, span: SPAN_S,
    stage: {
      cam: ortho(VIEW_TARGET, VIEW_WIDTH), sky: DARK_SKY,
      ...(painted ? { mark: painted, arm_skin: material({ base_color: [1, 1, 1, 1], unlit: true, op: 'mark' }) } : {}),
    },
    ...(painted ? { drawn: { material: 'arm_skin' } } : {}),
  });
}
export function litArmDoc(sha: string, sky: JsonObject): JsonObject {
  return playedDoc({
    title: 'A forearm with a painted disc, bent at the elbow', item: ARM, sha, clip: CLIP, span: SPAN_S,
    stage: {
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0.3, -0.25, 1.5], target: [0.11, -0.32, 0], fov: 30, near: 0.05, far: 50 } }, sky,
      sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.97, 0.92] }, at: { rot: [-35, 30, 0] } },
      mark: discOperator([0.03, 0.12, 0.45], [0.75, 0.5, 0.4]), arm_skin: material({ base_color: [0.75, 0.5, 0.4, 1], roughness: 0.6, op: 'mark' }),
    },
    drawn: { material: 'arm_skin' },
  });
}

const world = (bone: string): string => `items/${ARM}#${bone}/world`;
export const ARM_BONES = [world('upper_arm'), world('forearm')];
export const ARM_SKINNED = `items/${ARM}/skinned`;
export const armCall = (doc: string, asset: { sha: string; path: string }, extra: JsonObject): JsonObject =>
  ({ call: 'view3d', doc, from: 0, frames: POSES.length, fps: 1, assets: { [asset.sha]: asset.path }, ...extra });

export function elbowGaps(frames: Map<number, JsonObject>): string[] {
  return POSES.flatMap(({ t, degrees }) => {
    const what = `the arm at ${t} s`;
    const [upper, fore] = ARM_BONES.map((path) => matrixOf(valueOf(frameOf(frames, t, what), path, what)));
    const angle = upper && fore ? aboutZ(localOf(upper, fore)) : NaN;
    return Math.abs(angle - degrees) <= 0.001 ? [] : [`${what}: the elbow stands at ${angle.toFixed(4)}°, not ${degrees}°`];
  });
}

export function uncoveredVertices(out: string, frames: Map<number, JsonObject>): string[] {
  return POSES.flatMap(({ t, degrees }) => {
    const what = `the arm with its elbow at ${degrees}°`;
    const frame = frameOf(frames, t, what);
    const posed = positionsOf(valueOf(frame, ARM_SKINNED, what), what);
    const drawn = readLinear(out, frame, FLAT_SIZE, what);
    return MARKS.flatMap(({ vertex, bind, distance, inside }) => {
      const p = posed[vertex] ?? [NaN, NaN];
      const [x, y] = orthoPixel(VIEW_TARGET, VIEW_WIDTH, FLAT_SIZE, [p[0]!, p[1]!]).map(Math.floor) as [number, number];
      const inFrame = x >= 0 && y >= 0 && x < drawn.width && y < drawn.height;
      const color = inFrame ? [0, 1, 2].map((c) => drawn.at(x, y, c)) : [0, 0, 0];
      const shows = color[0]! > 3 * color[1]! ? 'the disc' : color[1]! > 3 * color[0]! ? 'plain skin' : 'neither';
      const wanted = inside ? 'the disc' : 'plain skin';
      return shows === wanted ? [] : [`elbow ${degrees}°: forearm vertex ${vertex}, ${mm(distance)} from the disc's centre at bind (${bind.map((v) => v.toFixed(4)).join(', ')}), should show ${wanted} but pixel (${x}, ${y}) shows ${shows} [${color.map((v) => v.toFixed(3)).join(', ')}]`];
    }).slice(0, 8);
  });
}
