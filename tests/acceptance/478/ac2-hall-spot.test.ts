import { describe, it } from 'vitest';
import {
  AC, CHANNELS, HALL, add, hallDoc, hallHit, inCone, inHall, inWallShadow, none, only, rayAt, readF32, relOff, requireMetal, runGpu, scale, useDir, useGpu,
  view3dCall, volumesOf, writeJson,
} from './helpers.ts';

const ID = AC[2];
const bin = useGpu();
const dir = useDir();
const [W, H] = HALL.size;
const LIT = 1; const NEAR = 0; const DARK = -1; const SHADOW = -2;

function classify(): { kind: Int8Array; length: Float32Array } {
  const kind = new Int8Array(W * H); const length = new Float32Array(W * H);
  const s = HALL.spot;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = rayAt(HALL.cam, x + 0.5, y + 0.5); const t = hallHit(HALL.cam.position, d, true);
    const n = 400; const reach = t + 1.5; let lit = 0; let near = false; let shadow = false;
    for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) / n) * reach; const p = add(HALL.cam.position, scale(d, at));
      if (at < t && inCone(p, -0.15, s.inner) && !inWallShadow(p, 0.15) && inHall(p, -0.15)) lit += reach / n;
      if (inCone(p, 0.5, s.outer) && !inWallShadow(p, -0.5) && inHall(p, 0.5)) near = true;
      if (at < t && inCone(p, -0.3, s.outer) && inHall(p, -0.3) && inWallShadow(p, -0.3)) shadow = true;
    }
    length[y * W + x] = lit;
    kind[y * W + x] = lit >= 1.5 ? LIT : near ? NEAR : shadow ? SHADOW : DARK;
  }
  return { kind, length };
}
const around = (kind: Int8Array, x: number, y: number, r: number, ok: (k: number) => boolean): boolean => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const xx = x + dx; const yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= W || yy >= H || !ok(kind[yy * W + xx]!)) return false;
  }
  return true;
};

function draw(froxels: boolean): { shafts: ReturnType<typeof readF32>; march: boolean; grid: string } {
  const out = dir();
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'hall', hallDoc({ froxels })), size: HALL.size, targets: ['shafts'], volumes: true })]);
  const f = only(reply!, froxels ? 'the hall with the grid' : 'the hall with the march');
  const key = volumesOf(f, froxels ? 'the hall with the grid' : 'the hall with the march');
  return { shafts: readF32(out, f.shafts, HALL.size, 'the shafts target'), march: key.march, grid: key.fog };
}

describe(`${ID} a spot light's cone in the hall's fog`, () => {
  it(`${ID} with the grid on the cone scatters inside it and nothing outside it or in the wall's shadow`, () => {
    requireMetal();
    const { kind } = classify();
    const { shafts } = draw(true);
    const failures: string[] = [];
    let lit = 0; let dark = 0; let shadowed = 0; let unlit = 0; let glowing = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = kind[y * W + x]!; const v = Math.max(shafts.at(x, y, 0), shafts.at(x, y, 1), shafts.at(x, y, 2));
      if (k === LIT) { lit++; if (!(v > 0)) { unlit++; if (unlit <= 5) failures.push(`pixel (${x}, ${y}), whose ray runs 1.5 m inside the lit cone, scatters ${v}`); } }
      else if (k < 0 && around(kind, x, y, 6, (n) => n < 0)) {
        dark++; if (k === SHADOW) shadowed++;
        if (v !== 0) { glowing++; if (glowing <= 5) failures.push(`pixel (${x}, ${y}), ${k === SHADOW ? 'whose ray crosses the cone only in the wall\'s shadow' : 'whose ray stays outside the cone'}, scatters ${v}`); }
      }
    }
    if (lit < 500 || dark < 500 || shadowed < 200) failures.push(`the fixture holds ${lit} pixels inside the lit cone, ${dark} clear of it (${shadowed} through the wall's shadow); it needs 500, 500 and 200`);
    if (unlit > 5) failures.push(`${unlit} of ${lit} pixels inside the lit cone scatter nothing`);
    if (glowing > 5) failures.push(`${glowing} of ${dark} pixels outside the cone or in the wall's shadow scatter light`);
    none(failures, 'the cone in the grid');
  }, 1_800_000);

  it(`${ID} the shafts from the grid match the per-pixel march within 5% along 10 view rays, and with the grid on the march draws nothing`, () => {
    requireMetal();
    const { kind, length } = classify();
    const candidates: [number, number][] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (length[y * W + x]! >= 2 && around(kind, x, y, 4, (n) => n === LIT)) candidates.push([x, y]);
    }
    const failures: string[] = [];
    if (candidates.length < 10) failures.push(`the fixture holds ${candidates.length} pixels 2 m inside the lit cone, under 10`);
    const rays = Array.from({ length: 10 }, (_, i) => candidates[Math.floor(((i + 0.5) * candidates.length) / 10)]!);
    const grid = draw(true); const march = draw(false);
    if (grid.march) failures.push('with the grid on, the frame reports the per-pixel shaft march drew');
    if (grid.grid !== 'froxels') failures.push(`with the grid on, the frame reports its fog drew as ${grid.grid}, not froxels`);
    if (!march.march) failures.push('with the grid off, the frame reports the per-pixel shaft march didn\'t draw');
    for (const [x, y] of rays) {
      for (let c = 0; c < 3; c++) {
        const g = grid.shafts.at(x, y, c); const m = march.shafts.at(x, y, c);
        if (!(m > 0) || !(relOff(g, m) <= 0.05)) failures.push(`pixel (${x}, ${y}): the ${CHANNELS[c]} shafts from the grid read ${g.toPrecision(5)}, the per-pixel march ${m.toPrecision(5)}, not within 5%`);
      }
    }
    none(failures, 'the grid against the march');
  }, 1_800_000);
});
