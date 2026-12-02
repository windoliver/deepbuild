import { DARK_SKY, box, camera, material, materialOperator, sessionDoc, step, sun, within, type Drawing, type Frame, type JsonObject, type Size } from './helpers.ts';
import { angleBetween, hitOnTop, normalFromLambert, tiltedToward, towardSun, type Pinhole, type TopFace, type V3 } from './reference.ts';

export const RELIEF = {
  size: [640, 640] as Size,
  cam: { position: [0, 3.1, 1.4] as V3, target: [0, 0, 0] as V3, fov: 50 },
  plate: { id: 'plate', pos: [0, 0, -0.62] as V3 },
  twin: { id: 'twin', pos: [0, 0, 0.62] as V3, mirror: [1, 1, -1] as V3 },
  thickness: 0.02,
  suns: [[-55, 0, 0], [-55, 120, 0], [-55, 240, 0]] as V3[],
  slope: 0.2,
  inset: 0.1,
  samples: 100,
  tolerance: 0.5,
};
export const PARTS = [RELIEF.plate.id, RELIEF.twin.id] as const;
export const reliefPinhole = (): Pinhole => ({ ...RELIEF.cam, size: RELIEF.size });

export const TOWARD_MINUS_V: V3 = [1, 0, 0];
export const UP: V3 = [0, 1, 0];
export const TILT = (Math.atan(RELIEF.slope) * 180) / Math.PI;
export const ANALYTIC_NORMAL: V3 = tiltedToward(UP, TOWARD_MINUS_V, TILT);

const topOf = (pos: V3): TopFace => ({ centre: [pos[0], pos[1] + RELIEF.thickness / 2, pos[2]], half: [0.5, 0.5] });

const HEIGHT_STEPS: JsonObject = {
  uv: step('uv0@1'),
  v: step('split@1', { x: 'uv', pick: 'y' }),
  h: step('mul@1', { a: 'v', b: RELIEF.slope }),
};
export const RELIEF_OP = 'relief';
export const BUMP = 'core.bump@1';
export const reliefOperator = (): JsonObject => materialOperator(
  'Relief from a height of 0.2 × uv0.v (m) at strength 1, through core.bump@1.',
  { ...HEIGHT_STEPS, bump_call: step('use@1', { name: BUMP, height: 'h', strength: 1 }) },
  { normal: 'bump_call.normal' },
);
export const FRAME_OP = 'frame_sign';
export const frameSignOperator = (): JsonObject => materialOperator(
  'Emission (w + 1) ÷ 2 from the tangent frame\'s handedness w.',
  {
    tg: step('tangent@1'), w: step('split@1', { x: 'tg', pick: 'w' }), half: step('mul@1', { a: 'w', b: 0.5 }),
    lifted: step('add@1', { a: 'half', b: 0.5 }), shown: step('compose@1', { x: 'lifted', y: 'lifted', z: 'lifted' }),
  },
  { emission: 'shown' },
);
export const LOOPED_CALL = 'bump_call';
export const loopedOperator = (stops: boolean): JsonObject => materialOperator(
  'core.bump@1 called inside a repeat.',
  {
    ...HEIGHT_STEPS,
    loop: step('repeat@1', {
      count: 2, accumulate: { acc: 0 }, ...(stops ? { stop_if: 'enough' } : {}),
      body: {
        [LOOPED_CALL]: step('use@1', { name: BUMP, height: 'h', strength: 1 }),
        bz: step('split@1', { x: `${LOOPED_CALL}.normal`, pick: 'z' }),
        acc: step('add@1', { a: 'acc', b: 'bz' }),
        enough: step('gt@1', { a: 'acc', b: 0.5 }),
      },
    }),
    lifted: step('mul@1', { a: 'loop.acc', b: 0.5 }),
    shown: step('compose@1', { x: 'lifted', y: 'lifted', z: 'lifted' }),
  },
  { emission: 'shown' },
);

export function reliefDoc(name: string, op: string, opItem: JsonObject, sunRot?: V3): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: camera(RELIEF.cam.position, RELIEF.cam.target, RELIEF.cam.fov), sky: DARK_SKY,
    [op]: opItem,
    matte: material({ base_color: [1, 1, 1, 1], metallic: 0, roughness: 0.5, specular_level: 0 }, op),
    [RELIEF.plate.id]: box([1, RELIEF.thickness, 1], RELIEF.plate.pos, 'matte'),
    [RELIEF.twin.id]: box([1, RELIEF.thickness, 1], RELIEF.twin.pos, 'matte', RELIEF.twin.mirror),
  };
  if (sunRot) items['sun'] = sun(sunRot);
  return sessionDoc(name, RELIEF.size, items);
}
export const reliefDrawings = (): Drawing[] => RELIEF.suns.map((rot, i) => ({ name: `relief-sun-${i}`, doc: reliefDoc(`relief-sun-${i}`, RELIEF_OP, reliefOperator(), rot), size: RELIEF.size }));

export function interiorSamples(frame: Frame, part: string): [number, number][] {
  const cam = reliefPinhole();
  const face = topOf(part === RELIEF.plate.id ? RELIEF.plate.pos : RELIEF.twin.pos);
  const all: [number, number][] = [];
  for (let y = 0; y < RELIEF.size[1]; y++) for (let x = 0; x < RELIEF.size[0]; x++) {
    if (hitOnTop(cam, face, x, y, RELIEF.inset) && within(frame.ids, part, x, y, 2)) all.push([x, y]);
  }
  if (all.length < RELIEF.samples) return all;
  return Array.from({ length: RELIEF.samples }, (_, k) => all[Math.floor((k * all.length) / RELIEF.samples)]!);
}

export interface Measured { part: string; pixel: [number, number]; normal: V3; off: number }
const brightness = (c: V3): number => (c[0] + c[1] + c[2]) / 3;
export function shadedNormals(frames: Frame[], part: string): Measured[] {
  const toSuns = RELIEF.suns.map(towardSun) as [V3, V3, V3];
  return interiorSamples(frames[0]!, part).map(([x, y]) => {
    const normal = normalFromLambert(toSuns, frames.map((f) => brightness(f.linear.at(x, y))) as V3);
    return { part, pixel: [x, y], normal, off: angleBetween(normal, ANALYTIC_NORMAL) };
  });
}
const fmt = (v: V3): string => `[${v.map((c) => c.toFixed(4)).join(', ')}]`;
export const leaning = (n: V3): string => (n[0] > 0 ? '−v' : '+v');
export function reliefFailures(frames: Frame[]): string[] {
  const failures: string[] = [];
  for (const part of PARTS) {
    const measured = shadedNormals(frames, part);
    if (measured.length < RELIEF.samples) {
      failures.push(`${part}: only ${measured.length} interior pixels show the part, not ${RELIEF.samples}`);
      continue;
    }
    const off = measured.filter((m) => !(m.off <= RELIEF.tolerance));
    if (off.length) {
      const worst = off.reduce((a, b) => (b.off > a.off || Number.isNaN(b.off) ? b : a));
      failures.push(`${part}: ${off.length} of ${measured.length} interior pixels shade with a normal more than ${RELIEF.tolerance}° from the analytic ${fmt(ANALYTIC_NORMAL)} (tilted ${TILT.toFixed(2)}° toward −v); the worst, pixel (${worst.pixel.join(', ')}), shades with ${fmt(worst.normal)}, ${worst.off.toFixed(2)}° from it, leaning toward ${leaning(worst.normal)}`);
    }
  }
  return failures;
}
export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}
