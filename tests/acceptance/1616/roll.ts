import { LICENSE } from '../526/gpu/helpers.ts';
import type { JsonObject } from '../527/mirror/helpers.ts';
import { HUBS, RADIUS, nodeOf } from './car.ts';

export const FRAME_RATE = 30;
export const FLICKS = 705_600_000;
const LAYER = 'alpha-main';
const SPAN = 2;
export const STARTS = 0.5;
const SPEED = 3;
const DEGREES = 180 / Math.PI;

type Phase = [from: number, share: number];
export interface Rolling { share: Phase[]; leavesGroundAt?: number }
export const itemOf = (wheel: string): string => wheel.replace('_', '-');

const channel = (target: string, points: [number, number][]): JsonObject => ({
  target, type: 'f32', keys: Object.fromEntries(points.map(([t, value], k) => [`k${k}`, { t: `${t}s`, value, interp: 'linear' }])),
});

function spin(phases: Phase[]): [number, number][] {
  const points: [number, number][] = [[0, 0]];
  let turned = 0;
  phases.forEach(([from, share], i) => {
    points.push([from, turned]);
    turned += (share * SPEED * ((phases[i + 1]?.[0] ?? SPAN) - from) * DEGREES) / RADIUS;
  });
  return [...points, [SPAN, turned]];
}

export function drivingShot(asset: string, rolling: Record<string, Rolling>): JsonObject {
  const wheels = Object.entries(rolling);
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [6, 2, 2], target: [0, 0.4, 2], fov: 45, near: 0.1, far: 60 } },
    ...Object.fromEntries(wheels.map(([wheel]) => [itemOf(wheel), { kind: 'mesh.asset@1', params: { sha256: asset, node: nodeOf(wheel) }, at: { pos: HUBS[wheel]!, rot: [0, 0, 0] } }])),
  };
  return {
    format: 1, profile: 'scene', title: 'Wheels on a road', description: 'The fixture car\'s wheels in a keyed shot with no physics.', size: [320, 240], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, transport: { span: `${SPAN}s`, frame_rate: [FRAME_RATE, 1] },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } },
    assets: { car: { sha256: asset, kind: 'mesh', license: LICENSE } },
    channels: Object.fromEntries(wheels.flatMap(([wheel, { share, leavesGroundAt }]) => {
      const [, height, start] = HUBS[wheel]!;
      const item = itemOf(wheel);
      return [
        [`${item}-travel`, channel(`items/${item}/at/pos/2`, [[0, start], [STARTS, start], [SPAN, start + SPEED * (SPAN - STARTS)]])],
        [`${item}-spin`, channel(`items/${item}/at/rot/0`, spin(share))],
        ...(leavesGroundAt === undefined ? [] : [[`${item}-lift`, channel(`items/${item}/at/pos/1`, [[0, height], [leavesGroundAt, height], [SPAN, height + 0.36 * (SPAN - leavesGroundAt)]])]]),
      ];
    })) as JsonObject,
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, layer: LAYER, ...item }])),
  };
}
