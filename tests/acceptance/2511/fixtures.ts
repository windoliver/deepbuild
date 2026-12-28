import {
  DARK_SKY, DAY_SKY, box, cameraItem, clone, doc3, frameSeconds, hexRgb, inset, keyed, linear, lit, look, orbitPosition, rect2, rotate, sunItem,
  through, unlit, type JsonObject, type JsonValue,
} from '../506/helpers.ts';
import { planeThrough, project, projectQuad, rectOf, type Pinhole, type Plane, type Quad, type Rect, type Rgb, type V2, type V3 } from './judges.ts';

const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const inner = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cameraOf = (c: Pinhole): JsonObject => cameraItem({ kind: 'perspective', ...c });
export function roleRgb(role: string): Rgb {
  const theLook = look();
  const hex = (theLook['palette'] as JsonObject)[String((theLook['roles'] as JsonObject)[role])];
  if (typeof hex !== 'string') throw Error(`the look has no role ${role}`);
  return hexRgb(hex);
}

export const DISPLAY_FACE_Z = 0.0201;
export const RECESS = {
  display: { size: [0.8, 0.5] as V2, bezel: 0.02, pos: [0, 1.2, 0] as V3 },
  window: [0.5, 0.3] as V2, texelsPerMetre: 400, texels: [200, 120] as V2,
  depth: 0.03, bezel: 0.03,
  turn: [[0, -24], [2, 24]] as [number, number][], fps: 8, frames: 16,
} as const;
export const RECESS_CAM: Pinhole = { position: [0.3, 1.5, 1.3], target: [0, 1.2, 0], fov: 40, size: [640, 480] };

export function recessDoc(): JsonObject {
  const [tw, th] = RECESS.texels;
  return doc3('inset-recessed', 'A recessed screen in a display face', RECESS_CAM.size, {
    cam: cameraOf(RECESS_CAM), sky: DARK_SKY, 'white-mat': unlit([1, 1, 1]),
    monitor: { kind: 'display@1', params: { size: [...RECESS.display.size], bezel: RECESS.display.bezel }, at: { pos: [...RECESS.display.pos], rot: [0, RECESS.turn[0]![1], 0] }, material: 'white-mat' },
    'monitor-inset': inset({
      face: 'monitor#screen', size: [...RECESS.window], px_per_unit: RECESS.texelsPerMetre, recess: { depth: RECESS.depth, bezel: RECESS.bezel },
      content: { ground: rect2('a0', [-100, -100, tw + 200, th + 200], 'glow'), bar: rect2('a1', [-30, 40, 90, 30], 'beacon') },
    }),
  }, { transport: { span: '2s' }, channels: { turn: linear('items/monitor/at/rot/1', RECESS.turn) } });
}

export interface Wall { name: 'top' | 'right' | 'bottom' | 'left'; quad: Quad; plane: Plane; faces: boolean }
export interface RecessShape { seconds: number; yaw: number; window: Quad; flush: Quad; opening: Quad; floor: Plane; face: Plane; walls: Wall[] }
export function recessAt(frame: number): RecessShape {
  const seconds = frameSeconds(frame, RECESS.fps);
  const yaw = keyed(RECESS.turn, seconds);
  const place = (x: number, y: number, z: number): V3 => plus(RECESS.display.pos, rotate([0, yaw, 0], [x, y, DISPLAY_FACE_Z + z]));
  const [hw, hh] = [RECESS.window[0] / 2, RECESS.window[1] / 2];
  const ring = (grow: number, z: number): [V3, V3, V3, V3] => [place(-hw - grow, hh + grow, z), place(hw + grow, hh + grow, z), place(hw + grow, -hh - grow, z), place(-hw - grow, -hh - grow, z)];
  const floor = ring(0, -RECESS.depth); const flush = ring(0, 0); const lip = ring(RECESS.bezel, 0);
  const normal = rotate([0, yaw, 0], [0, 0, 1]);
  const middle = place(0, 0, -RECESS.depth / 2);
  const names = ['top', 'right', 'bottom', 'left'] as const;
  const walls = names.map((name, k): Wall => {
    const corners: [V3, V3, V3, V3] = [lip[k]!, lip[(k + 1) % 4]!, floor[(k + 1) % 4]!, floor[k]!];
    const plane = planeThrough(corners[0], corners[1], corners[2]);
    const inward = inner(plane.normal, minus(middle, corners[0])) > 0 ? plane.normal : ([-plane.normal[0], -plane.normal[1], -plane.normal[2]] as V3);
    return { name, quad: projectQuad(RECESS_CAM, corners), plane, faces: inner(inward, minus(RECESS_CAM.position, corners[0])) > 0 };
  });
  return {
    seconds, yaw, window: projectQuad(RECESS_CAM, floor), flush: projectQuad(RECESS_CAM, flush), opening: projectQuad(RECESS_CAM, lip),
    floor: { point: floor[0], normal }, face: { point: flush[0], normal }, walls,
  };
}
export const contentShows = ([r, g, b]: Rgb): boolean => (g >= 140 && g - r >= 70 && g - b >= 50) || (b >= 170 && b - r >= 100 && b - g >= 30);

export const KIND = 'inset@1';
export const INSET_FIELDS = ['face', 'size', 'px_per_unit', 'recess', 'content', 'view', 'overflow', 'project'] as const;
export const CHECKED_INSET = 'screen-inset';
export const SIZE_PATH = `items/${CHECKED_INSET}/params/size`;
export const NON_PAIRS: JsonValue[] = [0.5, [0.5], [0.5, 0.3, 0.1]];
export function insetScene(size: JsonValue, cast: 'on-the-face' | 'projected' = 'on-the-face'): JsonObject {
  const item = (id: string, order: string, kind: string, params: JsonObject): JsonObject => ({ id, name: id, order, kind, params });
  const content = { ground: rect2('a0', [0, 0, 304, 184], 'ink') };
  const params: JsonObject = cast === 'projected' ? { size, content, project: {} } : { face: 'monitor#screen', size, px_per_unit: 400, content };
  return {
    format: 1, profile: 'scene', title: 'A screen in a display face', description: 'A display and the inset in its face, for the #2511 acceptance suite.', size: [480, 360],
    camera: 'cam', requires: { modules: { scene3d: '^1', marks2d: '^1' } },
    items: {
      cam: item('cam', 'a0', 'camera@1', { projection: 'perspective', position: [0.6, 1.6, 3.4], target: [0, 1.4, 0.1], fov: 40 }),
      monitor: item('monitor', 'a1', 'display@1', { size: [0.8, 0.5], bezel: 0.02 }),
      [CHECKED_INSET]: item(CHECKED_INSET, 'a2', KIND, params),
    },
  };
}

export const ARM = {
  safe: 24, fps: 20, frames: 80, size: [0.6, 0.2, 0.2] as V3, height: 0.3,
  slide: [[0, 0], [1.5, 1.9], [2, 1.9], [2.5, 1.46], [3.5, 1.4], [4, 0.6]] as [number, number][], turn: [[0, 0], [2, 80], [4, 80]] as [number, number][],
  tip: [0.3, 0.1, 0] as V3, point: [0, 0, 0] as V3, offset: [-60, -110] as V2, line: 'tint', labelBox: [140, 44] as V2,
} as const;
export const ARM_CAM: Pinhole = { position: [0, 1, 4], target: [0, 0.6, 0], fov: 40, size: [480, 270] };
export const CALLOUT = 'callout';
export const calloutParams = (leader: JsonObject = {}, extra: JsonObject = {}): JsonObject => ({
  template: 'Tip', role: 'caption', anchor: { item: 'arm', point: [...ARM.point] }, offset: [...ARM.offset], leader: { to: 'arm#tip', line: ARM.line, ...leader }, ...extra,
});
export const textOverlay = (params: JsonObject): JsonObject => ({ kind: 'overlay.text@1', params });
export function armDoc(overlays: Record<string, JsonObject> = {}, extra: JsonObject = {}): JsonObject {
  return doc3('arm-callout', 'A sliding arm under a callout', ARM_CAM.size, {
    cam: cameraOf(ARM_CAM), sky: DARK_SKY, 'wall-mat': unlit([0.35, 0.02, 0.12]), 'arm-mat': unlit([0.02, 0.05, 0.12]),
    backdrop: box([14, 8, 0.2], [0, 1, -1.5], 'wall-mat'),
    arm: { ...box(ARM.size, [0, ARM.height, 0], 'arm-mat'), at: { pos: [0, ARM.height, 0], rot: [0, 0, 0] }, anchors: { tip: { pos: [...ARM.tip], rot: [0, 0, 0] } } },
    ...overlays,
  }, { safe: ARM.safe, channels: { slide: linear('items/arm/at/pos/0', ARM.slide), turn: linear('items/arm/at/rot/1', ARM.turn) }, ...extra });
}
export function armPoint(frame: number, local: V3): V3 {
  const seconds = frameSeconds(frame, ARM.fps);
  return plus([keyed(ARM.slide, seconds), ARM.height, 0], rotate([0, keyed(ARM.turn, seconds), 0], local));
}
export const seenAt = (frame: number, local: V3): { x: number; y: number; depth: number } => project(ARM_CAM, armPoint(frame, local));
export const insideSafe = (x: number, y: number, size: [number, number] = ARM_CAM.size, safe: number = ARM.safe): number => Math.min(x - safe, size[0] - safe - x, y - safe, size[1] - safe - y);
export const insideFrame = (x: number, y: number, size: [number, number] = ARM_CAM.size): number => insideSafe(x, y, size, 0);
export interface ArmFrame { frame: number; tip: V2; point: V2; place: V2; tipInside: number; pointInside: number; depth: number; kind: 'shown' | 'hidden' | 'split' }
export function armFrame(frame: number): ArmFrame {
  const tip = seenAt(frame, ARM.tip); const point = seenAt(frame, ARM.point);
  const tipInside = insideSafe(tip.x, tip.y); const pointInside = insideSafe(point.x, point.y);
  const kind = tipInside >= 1 && pointInside >= 1 ? 'shown' : tipInside <= -1 && pointInside <= -1 ? 'hidden' : 'split';
  return { frame, tip: [tip.x, tip.y], point: [point.x, point.y], place: [point.x + ARM.offset[0], point.y + ARM.offset[1]], tipInside, pointInside, depth: Math.min(tip.depth, point.depth), kind };
}
export const ARM_FRAMES: ArmFrame[] = Array.from({ length: ARM.frames }, (_, n) => armFrame(n));
export const labelArea = (place: V2): Rect => [place[0] - 4, place[1] - 4, ARM.labelBox[0] + 8, ARM.labelBox[1] + 8];

export const STAGE = { size: [640, 360] as [number, number], safe: 24, fps: 2, sampled: [1, 3], half: [0.5, 1] as V2, small: [0.3, 0.3] as V2 } as const;
const STAGE_CAMS: Record<string, Pinhole> = {
  cam: { position: orbitPosition([0, 1, 0], 9, 0, 10), target: [0, 1, 0], fov: 40, size: STAGE.size },
  'left-cam': { position: orbitPosition([0, 0.8, 0], 9, -65, 20), target: [0, 0.8, 0], fov: 45, size: STAGE.size },
  'right-cam': { position: orbitPosition([0, 0.8, 0], 8, 65, 40), target: [0, 0.8, 0], fov: 45, size: STAGE.size },
};
export const viewOverlay = (camera: string, extra: JsonObject): JsonObject => ({ kind: 'overlay.view@1', params: { camera, include: ['stage'], border: 'ink', ...extra } });
export function stageDoc(views: Record<string, JsonObject> = {}): JsonObject {
  const drawn: Record<string, JsonObject> = {
    sky: DAY_SKY, sun: sunItem(3, 40),
    'floor-mat': lit([0.3, 0.32, 0.35]), 'post-mat': lit([0.75, 0.2, 0.15]), 'spin-mat': lit([0.2, 0.45, 0.7]), 'ball-mat': lit([0.85, 0.75, 0.2]),
    floor: box([12, 0.1, 12], [0, -0.05, 0], 'floor-mat'),
    post: box([0.6, 2, 0.6], [-1.7, 1, 0.4], 'post-mat'),
    spinner: { ...box([1.2, 0.8, 0.5], [0.6, 0.4, -0.8], 'spin-mat'), at: { pos: [0.6, 0.4, -0.8], rot: [0, 0, 0] } },
    roller: box([0.5, 0.5, 0.5], [-1, 0.25, 1.6], 'ball-mat'),
  };
  const cameras = Object.fromEntries(Object.entries(STAGE_CAMS).map(([id, c]) => [id, cameraOf(c)]));
  return doc3('split-stage', 'A stage seen from two sides', STAGE.size, { ...cameras, ...drawn, ...views }, {
    safe: STAGE.safe, collections: { stage: { members: ['sky', 'sun', 'floor', 'post', 'spinner', 'roller'] } },
    channels: { spin: linear('items/spinner/at/rot/1', [[0, 0], [4, 180]]), roll: linear('items/roller/at/pos/0', [[0, -1], [4, 1.2]]) },
  });
}
export const stageFrom = (camera: string): JsonObject => through(stageDoc(), camera);
export const stageRect = (share: V2, anchor: string): Rect => rectOf(STAGE.size, STAGE.safe, share, anchor);

export const FLUSH = { size: [0.76, 0.46] as V2, cam: { position: [0.6, 1.6, 3.4], target: [0, 1.4, 0.1], fov: 40, size: [480, 360] } as Pinhole } as const;
export function flushDoc(texelsPerMetre: JsonValue): JsonObject {
  return doc3('inset-flush', 'A screen in a display face', FLUSH.cam.size, {
    cam: cameraOf(FLUSH.cam), sky: DARK_SKY, 'white-mat': unlit([1, 1, 1]),
    monitor: { kind: 'display@1', params: { size: [0.8, 0.5], bezel: 0.02 }, at: { pos: [0, 1.2, 0], rot: [0, 0, 0] }, material: 'white-mat' },
    'monitor-inset': inset({ face: 'monitor#screen', size: [...FLUSH.size], px_per_unit: texelsPerMetre, content: { ground: rect2('a0', [-4000, -4000, 12000, 12000], 'glow') } }),
  });
}

export const TOGGLE: JsonObject = { kind: 'toggle', class: 'view', label: 'Show the arm', binds: ['items/arm/visible'], default: true };
export const controlsDoc = (controls: JsonValue): JsonObject => armDoc({ panel: { kind: 'overlay.controls@1', params: { controls, anchor: 'sw' } } }, { controls: { 'show-arm': clone(TOGGLE) } });

export const TEXT_ROLES = ['eyebrow', 'title', 'caption', 'readout', 'hint'] as const;
export function typeDoc(change: { id: string; field: string; value: JsonValue } | null = null): JsonObject {
  const overlays: Record<string, JsonObject> = {};
  TEXT_ROLES.forEach((role, k) => {
    const params: JsonObject = { role, font: 'mono', max_width: 160, margin: 32, anchor: 'nw' };
    if (k === 0) params['template'] = 'Arm';
    else { params['runs'] = [{ text: 'Arm ', role }, { text: 'tip', role: 'hint' }]; params['below'] = `line-${TEXT_ROLES[k - 1]!}`; }
    overlays[`line-${role}`] = textOverlay(params);
  });
  if (change) (overlays[change.id]!['params'] as JsonObject)[change.field] = change.value;
  return armDoc(overlays);
}
export const TYPE_REFUSALS: { field: string; value: JsonValue }[] = [
  { field: 'role', value: 'banner' }, { field: 'font', value: 7 }, { field: 'runs', value: 'Arm tip' },
  { field: 'max_width', value: [160] }, { field: 'below', value: 'line-nowhere' }, { field: 'margin', value: [32] },
];

export const LEADER_STILL = 0;
export const LEADER_REFUSALS: { field: string; value: JsonValue }[] = [
  { field: 'width', value: [1.5] }, { field: 'dash', value: 'dashed' }, { field: 'end', value: 'star' }, { field: 'elbow', value: 'vertical' }, { field: 'gap', value: [4] },
];
