import { describe, it } from 'vitest';
import {
  AC, DARK_SKY, DOWN, HALL, HALL_LOOK, type JsonObject, type Pinhole, type Rgba, type V3, area, box, cameraOf, hallDoc, linearOf, luxAtPixel, matte, none,
  only, penumbraWidth, project, readF32, requireMetal, runGpu, sessionDoc, sunlitInHall, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();

function patchPixels(): [number, number][] {
  const seen = new Set<string>(); const out: [number, number][] = [];
  for (let x = -4.5; x <= 4.5; x += 0.05) for (let z = -5.5; z <= 5.5; z += 0.05) {
    if (!sunlitInHall([x, 0, z], -0.2)) continue;
    const [px, py] = project(HALL.cam, [x, 0, z]);
    if (px < 1 || py < 1 || px >= HALL.size[0] - 1 || py >= HALL.size[1] - 1 || seen.has(`${px},${py}`)) continue;
    seen.add(`${px},${py}`); out.push([px, py]);
  }
  return out;
}

function hallFailures(): string[] {
  const out = dir();
  const glazings = ['open', 'glass', 'glass_cast', 'walled'] as const;
  const replies = runGpu(bin(), out, glazings.map((g) => view3dCall({ doc: writeJson(out, g, hallDoc(g)), look: HALL_LOOK, size: HALL.size, targets: ['linear', 'shafts'] })));
  const frames = replies.map((r, i) => only(r, `the hall, ${glazings[i]}`));
  const img = Object.fromEntries(glazings.map((g, i) => [g, linearOf(out, frames[i]!, HALL.size, `the hall, ${g}`)])) as Record<typeof glazings[number], Rgba>;
  const pixels = patchPixels();
  const failures: string[] = [];
  if (pixels.length < 200) failures.push(`the sunlit patch covers only ${pixels.length} floor pixels of the view, too few to read`);
  const compare = (a: Rgba, b: Rgba, what: string): void => {
    let worst = 0; let at: [number, number] = [0, 0];
    for (const [x, y] of pixels) for (let c = 0; c < 3; c++) {
      const off = Math.abs(a.at(x, y, c) - b.at(x, y, c)) / Math.max(1e-9, b.at(x, y, c));
      if (off > worst) { worst = off; at = [x, y]; }
    }
    if (!(worst <= 0.01)) failures.push(`${what}: the floor's sunlit patch is off by ${(worst * 100).toFixed(2)}% at pixel (${at[0]}, ${at[1]}), more than 1%`);
  };
  compare(img.glass, img.open, 'the window glazed at transmission 1 against the same window unglazed');
  compare(img.glass_cast, img.walled, 'the glass with shadow: cast against the wall-shadowed floor');
  const shafts = readF32(out, frames[1]!.shafts, HALL.size, 'the glazed hall\'s shafts target');
  let total = 0;
  for (let y = 0; y < HALL.size[1]; y++) for (let x = 0; x < HALL.size[0]; x++) for (let c = 0; c < 3; c++) total += shafts.at(x, y, c);
  if (!(total > 0)) failures.push(`the shafts through the glass add ${total} over the whole view, not above zero`);
  return failures;
}

const AREA_CAM: Pinhole = { position: [0, 0.4, 2.5], target: [0.2, 0, 0], fov: 30, size: [800, 500] };
function areaBoxDoc(id: string, gap: number | null): JsonObject {
  return sessionDoc(id, AREA_CAM.size, {
    cam: cameraOf(AREA_CAM), sky: DARK_SKY, white: matte(1),
    floor: box([6, 0.2, 6], [0, -0.1, 0], { material: 'white' }),
    lamp: area(800, [0, 2, 0], DOWN, { size: [0.3, 0.3], shadow: true }),
    ...(gap === null ? {} : { slab: box([0.4, 0.02, 0.4], [0, gap + 0.01, 0], { material: 'white' }) }),
  }, { light_policy: { shadowed: { spots: 2, points: 2 } } });
}
function areaBoxFailures(): string[] {
  const out = dir();
  const gaps = [null, 0.05, 0.3] as const;
  const replies = runGpu(bin(), out, gaps.map((g) => view3dCall({ doc: writeJson(out, `box-${g}`, areaBoxDoc(`area-box-${g ?? 'none'}`, g)), size: AREA_CAM.size, targets: ['linear'] })));
  const img = replies.map((r, i) => linearOf(out, only(r, `the box lifted ${gaps[i]}`), AREA_CAM.size, `the box lifted ${gaps[i]}`));
  const lux = (k: number, p: V3): number => { const [x, y] = project(AREA_CAM, p); return luxAtPixel(img[k]!, x, y, 1)[1]; };
  const failures: string[] = [];
  const free = lux(0, [0, 0, 0]);
  const centre = lux(1, [0, 0, 0]);
  if (!(centre < 0.1 * free)) failures.push(`the box at 0.05 m: the floor at its shadow's centre takes ${centre.toFixed(2)} lx, not under 10% of the unshadowed ${free.toFixed(2)} lx`);
  const xs: number[] = []; for (let x = 0.12; x <= 0.45; x += 0.001) xs.push(x);
  const widthAt = (k: number): number => {
    const v = xs.map((x) => lux(k, [x, 0, 0]) / lux(0, [x, 0, 0]));
    return penumbraWidth(xs, v).width;
  };
  const low = widthAt(1); const high = widthAt(2);
  if (!(high >= 3 * low)) failures.push(`the penumbra is ${(low * 1000).toFixed(1)} mm with the box at 0.05 m and ${(high * 1000).toFixed(1)} mm at 0.3 m, widening ${(high / low).toFixed(2)} times, not at least 3`);
  return failures;
}

describe(`${ID} glass lets the sun through, a cast glass shadows, and an area light's box shadow softens with height`, () => {
  it(`${ID} the hall's sunlit patch under glass at transmission 1 equals the unglazed window's within 1% with shafts above zero, and under shadow: cast equals the wall-shadowed floor within 1%`, () => {
    requireMetal();
    none(hallFailures(), 'the glazed hall');
  }, 3_600_000);

  it(`${ID} a 0.3 m rect light 2 m up shadows a box's centre under 10% of the unshadowed floor, and its penumbra widens at least 3 times from 0.05 m to 0.3 m`, () => {
    requireMetal();
    none(areaBoxFailures(), 'the box under the rect light');
  }, 3_600_000);
});
