import { arr, num, obj, runGpu, str, writeJson, type JsonObject, type Startup, type V3 } from '../449/helpers.ts';
import { readF32, type F32 } from '../382/helpers.ts';
import { drawn } from '../462/helpers.ts';
import { inkLook } from '../4867/helpers.ts';
import { asItem, passOp } from '../431/helpers.ts';

export { TIMEOUT, failsNaming, none, requireGpu, useBins, useDir } from '../449/helpers.ts';

export const AC1 = '#5792.a3528566';
export const AC2 = '#5792.0dc89627';
export const AC3 = '#5792.678ccda2';

export type Planted = 'normal_hidden_face_through_bias' | 'emission_hidden_face_through_bias';
export type Target = 'normal' | 'emission';

const SIZE: [number, number] = [320, 200];
const PX = 40;
const AIM: V3 = [0, 1.25, 0];
const screenX = (x: number): number => SIZE[0] / 2 + (x - AIM[0]) * PX;
const screenY = (y: number): number => SIZE[1] / 2 - (y - AIM[1]) * PX;

const PANEL = { x: [-3.5, 3.5], z: [-0.2, 0], height: 2 } as const;
const FACE = { x0: Math.ceil(screenX(PANEL.x[0])) + 2, x1: Math.floor(screenX(PANEL.x[1])) - 2, y0: Math.ceil(screenY(PANEL.height)) + 2, y1: Math.floor(screenY(0)) - 2 };
const PLATE = { length: 1.5, thickness: 0.004, nearZ: -0.21, height: 1.6 } as const;
const PLATES = [85, 87, 89, 89.5].map((deg, i) => ({ deg, column: 60 + 60 * i }));

const OWN_NORMAL: V3 = [0, 0, 1];
const OWN_EMISSION: V3 = [0, 1, 0];
const HIDDEN_EMISSION: V3 = [4, 0, 0];

const tilt = (deg: number): number => ((90 - deg) * Math.PI) / 180;
const hiddenNormals = (deg: number): V3[] => [[-Math.cos(tilt(deg)), 0, -Math.sin(tilt(deg))], [Math.cos(tilt(deg)), 0, Math.sin(tilt(deg))]];

function plateOutline(deg: number, column: number): [number, number][] {
  const a = tilt(deg);
  const x = (column + 0.45 - SIZE[0] / 2) / PX + AIM[0];
  const back: [number, number] = [x + PLATE.length * Math.sin(a), PLATE.nearZ - PLATE.length * Math.cos(a)];
  const side = (p: [number, number]): [number, number] => [p[0] + PLATE.thickness * Math.cos(a), p[1] + PLATE.thickness * Math.sin(a)];
  return [[x, PLATE.nearZ], back, side(back), side([x, PLATE.nearZ])];
}

const slab = (outline: [number, number][], thickness: number, material: string): JsonObject =>
  ({ kind: 'slab@1', params: { outline, thickness, shade: 'flat', paint: { fill: { role: 'body' } } }, material });
const glowing = (color: V3, strength: number): JsonObject => ({ kind: 'material@1', params: { base_color: [0.6, 0.6, 0.6, 1], roughness: 1, emission: color, emission_strength: strength } });

const copiedToColor = (target: Target): JsonObject => asItem(passOp('copy', {
  src: { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } },
  core: { type: 'texture', from: { texture: { target: { op: 'core', output: target } } } },
}, {
  px: { op: 'pixel@1', args: {} },
  c: { op: 'load@1', args: { tex: 'src', ixy: 'px' } }, t: { op: 'load@1', args: { tex: 'core', ixy: 'px' } },
  ca: { op: 'split@1', args: { x: 'c', pick: 'w' } },
  tx: { op: 'split@1', args: { x: 't', pick: 'x' } }, ty: { op: 'split@1', args: { x: 't', pick: 'y' } }, tz: { op: 'split@1', args: { x: 't', pick: 'z' } },
  out: { op: 'compose@1', args: { x: 'tx', y: 'ty', z: 'tz', w: 'ca' } },
}, 'out'));

export function fixtureDoc(target: Target): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: AIM, orbit: { azimuth: 0, elevation: 0, distance: 10 }, view_width: SIZE[0] / PX, near: 0.1, far: 40 } },
    sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: false, angle: 0.53 }, at: { rot: [0, 0, 0] } },
    'face-glow': glowing([0, 1, 0], 1),
    'hidden-glow': glowing([1, 0, 0], 4),
    panel: slab([[PANEL.x[0], PANEL.z[0]], [PANEL.x[1], PANEL.z[0]], [PANEL.x[1], PANEL.z[1]], [PANEL.x[0], PANEL.z[1]]], PANEL.height, 'face-glow'),
  };
  PLATES.forEach((p) => { items[`plate-${p.deg}`] = slab(plateOutline(p.deg, p.column), PLATE.height, 'hidden-glow'); });
  items['copy'] = copiedToColor(target);
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], i) => { withIds[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id: 'doc-5792-hidden-faces', profile: 'scene', title: 'A face toward the camera and faces edge-on behind it', description: 'A #5792 acceptance fixture.',
    size: SIZE, seed: 5792, camera: 'cam', requires: { modules: { scene3d: '^1', effects: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, transport: { span: '1s' }, items: withIds,
  };
}

const view3d = (doc: string, msaa?: 1): JsonObject => ({
  call: 'view3d', doc, look: inkLook('hidden-faces', { role: 'ink', width: 1, angle: 30 }), size: SIZE, fps: 15, from: 0, frames: 1, capture: [0],
  targets: ['pre_tone'], ...(msaa ? { msaa } : {}),
});

interface Drawn { label: string; samples: number; image: F32 }
export function drawFixture(bin: string, dir: string, target: Target, planted?: Planted): Drawn[] {
  const doc = writeJson(dir, `hidden-faces-${target}.json`, fixtureDoc(target));
  const replies = runGpu(bin, dir, [view3d(doc, 1), view3d(doc)], (planted ? { planted } : {}) as unknown as Startup);
  return replies.map((reply, i) => {
    const label = i === 0 ? 'msaa 1' : 'the view\'s MSAA count';
    drawn(reply, `the fixture at ${label}`);
    const frame = obj(arr(reply['frames'], `the fixture at ${label}: frames`)[0], `the fixture at ${label}: frame 0`);
    return {
      label,
      samples: num(obj(reply['surface'], `the fixture at ${label}: surface`)['msaa'], `the fixture at ${label}: surface.msaa`),
      image: readF32(dir, str(frame['pre_tone'], `the fixture at ${label}: frame 0's pre_tone`), SIZE, `the ${target} target copied to color at ${label}`),
    };
  });
}

const at = (image: F32, x: number, y: number): V3 => {
  const o = (y * image.width + x) * 4;
  return [image.rgba[o]!, image.rgba[o + 1]!, image.rgba[o + 2]!];
};
const shown = (v: V3): string => `(${v.map((c) => c.toFixed(3)).join(', ')})`;
const degreesApart = (a: V3, b: V3): number => {
  const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
  return Number.isFinite(cos) ? (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI : 180;
};
const near = (a: V3, b: V3, tol: number): boolean => a.every((c, k) => Math.abs(c - b[k]!) <= tol);

function sampleProblems(runs: readonly Drawn[]): string[] {
  const [single, view] = runs;
  return [
    ...(single!.samples === 1 ? [] : [`the call with msaa 1 drew at ${single!.samples} samples a pixel, not 1`]),
    ...(view!.samples > 1 ? [] : [`the view drew at ${view!.samples} samples a pixel, not its MSAA count`]),
  ];
}

function faceProblems(runs: readonly Drawn[], what: string, wrong: (v: V3) => string | null): string[] {
  const total = (FACE.x1 - FACE.x0) * (FACE.y1 - FACE.y0);
  return [...sampleProblems(runs), ...runs.flatMap(({ label, image }) => {
    const bad: string[] = [];
    for (let y = FACE.y0; y < FACE.y1; y++) for (let x = FACE.x0; x < FACE.x1; x++) {
      const why = wrong(at(image, x, y));
      if (why) bad.push(`(${x}, ${y}) ${why}`);
    }
    return bad.length ? [`at ${label}: ${bad.length} of ${total} pixels of the visible face don't hold ${what}: ${bad.slice(0, 8).join('; ')}`] : [];
  })];
}

export const normalProblems = (runs: readonly Drawn[]): string[] => faceProblems(runs, 'its own normal (0, 0, 1)', (n) => {
  const off = degreesApart(n, OWN_NORMAL);
  if (off <= 1) return null;
  const [nearest] = PLATES.map((p) => ({ deg: p.deg, apart: Math.min(...hiddenNormals(p.deg).map((h) => degreesApart(n, h))) })).sort((a, b) => a.apart - b.apart);
  return `reads ${shown(n)}, ${off.toFixed(1)}° off${nearest!.apart <= 2 ? `: a hidden face's normal, nearest the plate at ${nearest!.deg}° to the view` : ''}`;
});

export const emissionProblems = (runs: readonly Drawn[]): string[] => faceProblems(runs, `its own emission ${shown(OWN_EMISSION)}`, (e) => {
  if (near(e, OWN_EMISSION, 0.02)) return null;
  return `reads ${shown(e)}${near(e, HIDDEN_EMISSION, 0.1) ? `: a hidden face's emission ${shown(HIDDEN_EMISSION)}` : ''}`;
});
