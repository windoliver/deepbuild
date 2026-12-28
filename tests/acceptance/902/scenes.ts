import { presented, show, type JsonObject } from '../405/helpers.ts';
import {
  degrees, rackFrameOf, restAngleOfDriven, ridingOf, tipRadius, toothCentre,
  type GearNumbers, type Lift, type P2, type RackFrame, type Riding,
} from './geometry.ts';
import { along, box, builtSolid, camItem, gearItem, mechRun, mechScene, meshItem, plus, providedCall, rackItem, slider, type V3 } from './helpers.ts';

export const FLICKS = 705_600_000;
export const FRAME = FLICKS / 60;
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB902D', n);

export const GEAR20: GearNumbers = { teeth: 20, module: 2, pressureAngle: 20, width: 6 };
export const PINION18: GearNumbers = { teeth: 18, module: 1.5, pressureAngle: 20, width: 6 };
export const WHEEL36: GearNumbers = { teeth: 36, module: 1.5, pressureAngle: 20, width: 6 };
export const PINION32: GearNumbers = { teeth: 32, module: 4, pressureAngle: 20, width: 10 };
export const CENTRES_MM = 40.5;
export const BACKLASH_MM = 0.05;
export const RACK = { teeth: 40, module: 4, width: 10, height: 12 } as const;
export const CAM = { baseRadius: 15, rise: 6, width: 8, plate: 2 } as const;

const camera = (axis: number, back: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position: plus(along(axis, 0, back), along(axis, 1, back / 5)), target: [0, 0, 0], fov: 40 } });
export const pictured = (items: Record<string, JsonObject>, axis: number, back: number): Record<string, JsonObject> => ({ cam: camera(axis, back), ...items });
export const PICTURE: JsonObject = { camera: 'cam', size: [640, 480] };

export const gearScene = (g: GearNumbers, id: string): JsonObject => mechScene(`A ${g.teeth}-tooth gear`, { [id]: gearItem(g.teeth, g.module, g.width) });

export interface PairFrame { axis: number; restDeg: number; pinion: P2[]; wheel: P2[] }
export function pairFrameOf(bin: string, evidence: string): PairFrame {
  const doc = docId(90);
  const apart = mechScene('Two gears apart', { pinion18: gearItem(18, 1.5, 6), wheel36: gearItem(36, 1.5, 6, { pos: [1, 1, 1] }) });
  const [shown, built] = mechRun(bin, evidence, [doc], {}, [show(doc, apart), providedCall(doc)]);
  presented(shown!, 'the 18 and 36-tooth gears apart');
  const pinion = builtSolid(built!, 'pinion18', PINION18.width, 'the 18-tooth gear');
  const wheel = builtSolid(built!, 'wheel36', WHEEL36.width, 'the 36-tooth gear');
  const restDeg = degrees(restAngleOfDriven(toothCentre(pinion.outline, PINION18), PINION18, toothCentre(wheel.outline, WHEEL36), WHEEL36));
  return { axis: pinion.axis, restDeg, pinion: pinion.outline, wheel: wheel.outline };
}
export const REACH = { driver: tipRadius(PINION18), driven: tipRadius(WHEEL36) };

export interface PairOptions { centresMm?: number; wheelModule?: number; drivenBy?: 'theta' | 'time'; ratio?: 'mesh' | number; extra?: Record<string, JsonObject>; drivers?: Record<string, JsonObject>; picture?: boolean }
export function pairScene(f: { axis: number; restDeg: number }, o: PairOptions = {}): JsonObject {
  const rest = f.restDeg.toFixed(9);
  const source: JsonObject = o.drivenBy === 'time' ? { t: 'time' } : { t: 'controls/theta/value' };
  const angle = o.drivenBy === 'time' ? '60 * t' : 't';
  const ratio = o.ratio ?? 'mesh';
  const turning: Record<string, JsonObject> = o.drivenBy === undefined ? {} : {
    turn_pinion: { target: `items/pinion18/at/rot/${f.axis}`, expr: angle, vars: source },
    turn_wheel: ratio === 'mesh'
      ? { target: `items/wheel36/at/rot/${f.axis}`, expr: `${rest} - ${angle} * r`, vars: { ...source, r: 'pair.ratio' } }
      : { target: `items/wheel36/at/rot/${f.axis}`, expr: `${rest} - ${angle} * ${ratio}`, vars: source },
  };
  const items: Record<string, JsonObject> = {
    pinion18: gearItem(18, 1.5, 6),
    wheel36: gearItem(36, o.wheelModule ?? 1.5, 6, { pos: along(f.axis, 1, (o.centresMm ?? CENTRES_MM) / 1000), rot: along(f.axis, 0, f.restDeg) }),
    pair: meshItem('pinion18', 'wheel36'),
    ...(o.extra ?? {}),
  };
  return mechScene('An 18-tooth gear driving a 36-tooth gear', o.picture ? pictured(items, f.axis, 0.2) : items, {
    ...(o.drivenBy === 'theta' ? { controls: { theta: slider('Driving angle', [0, 360]) } } : {}),
    ...(o.drivenBy === 'time' ? { transport: { span: '6s' } } : {}),
    ...(o.picture ? PICTURE : {}),
    ...(o.drivenBy !== undefined || o.drivers ? { drivers: { ...turning, ...(o.drivers ?? {}) } } : {}),
  });
}

export interface RackPlace { axis: number; frame: RackFrame; pinionRestDeg: number; way: 1 | -1; restAlongMm: number; pos: V3; slides: number }
export function rackPlaceOf(bin: string, evidence: string): RackPlace {
  const doc = docId(91);
  const apart = mechScene('A pinion and a rack apart', { pinion32: gearItem(32, 4, 10), rack1: rackItem(RACK.teeth, RACK.module, RACK.width, RACK.height, { pos: [2, 2, 2] }) });
  const [shown, built] = mechRun(bin, evidence, [doc], {}, [show(doc, apart), providedCall(doc)]);
  presented(shown!, 'the pinion and the rack apart');
  const pinion = builtSolid(built!, 'pinion32', PINION32.width, 'the 32-tooth pinion');
  const rack = builtSolid(built!, 'rack1', RACK.width, 'the rack');
  if (rack.axis !== pinion.axis) throw Error(`the rack's teeth are extruded along axis ${rack.axis} and the pinion's along axis ${pinion.axis}; this suite places a rack beside a gear without turning it (README: Conventions fixed)`);
  const frame = rackFrameOf(rack.outline, RACK.module);
  const face = frame.teethFace;
  const towardsRack = frame.along === 0 ? -face * 90 : face > 0 ? 180 : 0;
  const way: 1 | -1 = frame.along === 0 ? face : (-face as 1 | -1);
  const pitch = Math.PI * RACK.module;
  const wanted = frame.middle + way * 100.53;
  const space = frame.toothCentres.map((c) => c + pitch / 2).reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a));
  const restAlongMm = -space;
  const pos = plus(plus(along(pinion.axis, 1 + frame.along, restAlongMm / 1000), along(pinion.axis, 2 - frame.along, (-face * 64 - frame.pitchLine) / 1000)), along(pinion.axis, 0, (pinion.low - rack.low) / 1000));
  return { axis: pinion.axis, frame, pinionRestDeg: towardsRack - degrees(toothCentre(pinion.outline, PINION32)), way, restAlongMm, pos, slides: (pinion.axis + 1 + frame.along) % 3 };
}
export function rackScene(p: RackPlace, thetaAt: number, extra: Record<string, JsonObject> = {}, drivers: Record<string, JsonObject> = {}): JsonObject {
  return mechScene('A 32-tooth pinion driving a rack', {
    pinion32: gearItem(32, 4, 10, { rot: along(p.axis, 0, p.pinionRestDeg) }),
    rack1: rackItem(RACK.teeth, RACK.module, RACK.width, RACK.height, { pos: p.pos }),
    drive: meshItem('pinion32', 'rack1'),
    ...extra,
  }, {
    controls: { theta: slider('Driving angle', [0, 180], thetaAt) },
    drivers: {
      turn_pinion: { target: `items/pinion32/at/rot/${p.axis}`, expr: `${p.pinionRestDeg.toFixed(9)} + t`, vars: { t: 'controls/theta/value' } },
      slide_rack: { target: `items/rack1/at/pos/${p.slides}`, expr: `${(p.restAlongMm / 1000).toFixed(12)} + ${p.way} * (t * pi / 180) * r / 1000`, vars: { t: 'controls/theta/value', r: 'drive.ratio' } },
      ...drivers,
    },
  });
}

export interface CamFrame { axis: number; outline: P2[]; riding: Riding }
export function lobeOf(bin: string, evidence: string, lift: Lift, planted?: string): { axis: number; outline: P2[] } {
  const doc = docId(92);
  const [, built] = mechRun(bin, evidence, [doc], {}, [show(doc, mechScene('A cam alone', { cam1: camItem(lift, CAM.baseRadius, CAM.width) })), providedCall(doc)], planted);
  const solid = builtSolid(built!, 'cam1', CAM.width, planted ? `the cam under planted ${planted}` : 'the cam');
  return { axis: solid.axis, outline: solid.outline };
}
export function camFrameOf(bin: string, evidence: string, lift: Lift): CamFrame {
  const lobe = lobeOf(bin, evidence, lift);
  return { ...lobe, riding: ridingOf(lobe.outline, CAM.baseRadius, lift, 90, CAM.rise) };
}
export const followerDirection = (f: CamFrame): V3 => plus(along(f.axis, 1, Math.cos(f.riding.follower)), along(f.axis, 2, Math.sin(f.riding.follower)));
export function camScene(f: CamFrame, lift: Lift, baseRadiusMm: number = CAM.baseRadius, picture = false): JsonObject {
  const [c, s] = [Math.cos(f.riding.follower), Math.sin(f.riding.follower)];
  const rides = `(${baseRadiusMm + CAM.plate / 2} + table(cam1.lift, 30 * t)) / 1000`;
  const at = (baseRadiusMm + CAM.plate / 2) / 1000;
  const items: Record<string, JsonObject> = {
    cam1: camItem(lift, baseRadiusMm, CAM.width),
    follower: box(plus(plus(along(f.axis, 1, CAM.plate / 1000), along(f.axis, 2, 0.03)), along(f.axis, 0, CAM.width / 1000)), plus(along(f.axis, 1, c * at), along(f.axis, 2, s * at)), along(f.axis, 0, degrees(f.riding.follower))),
  };
  return mechScene('A cam and its flat follower', picture ? pictured(items, f.axis, 0.15) : items, {
    transport: { span: '12s' },
    ...(picture ? PICTURE : {}),
    drivers: {
      spin: { target: `items/cam1/at/rot/${f.axis}`, expr: `${-f.riding.turns} * 30 * t`, vars: { t: 'time' } },
      lift_u: { target: `items/follower/at/pos/${(f.axis + 1) % 3}`, expr: `${c.toFixed(12)} * ${rides}`, vars: { t: 'time' } },
      lift_v: { target: `items/follower/at/pos/${(f.axis + 2) % 3}`, expr: `${s.toFixed(12)} * ${rides}`, vars: { t: 'time' } },
    },
  });
}
export const liftRead = (pos: V3, f: CamFrame, baseRadiusMm: number = CAM.baseRadius): number =>
  (pos[(f.axis + 1) % 3]! * Math.cos(f.riding.follower) + pos[(f.axis + 2) % 3]! * Math.sin(f.riding.follower)) * 1000 - baseRadiusMm - CAM.plate / 2;
