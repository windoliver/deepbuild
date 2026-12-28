import { describe, expect, it } from 'vitest';
import {
  AC, DARK_SKY, FURNACE_SKY, box, failsNaming, lum, material, mean, none, ortho, patch, readLinear, requireMetal, runGpu, sessionDoc, sunFrom, useDir, useGpu,
  view3dCall, writeJson, type GpuPlanted, type JsonObject,
} from './helpers.ts';
import { fiberLobe, fromAngles, highlightOffset, peakOfLog, rad, samplePairs, type HairField, type Pair, type V3 } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const TIMEOUT = 3_600_000;
const E = 10;
const PAIR_SIZE: [number, number] = [32, 32];
const FURNACE_SIZE: [number, number] = [64, 64];
const SWEEP_SIZE: [number, number] = [552, 552];
const SWEEP_WIDTH = 0.46;
const SWEEP_LIGHT = 20;
const SWEEP_STEP = 0.1;
const SWEEP_SIDE = 11;

const away = (w: V3, d: number): V3 => w.map((x) => x * d) as V3;

function pairDoc(k: number, pair: Pair): JsonObject {
  return sessionDoc(`pair-${k}`, PAIR_SIZE, {
    cam: ortho(away(pair.wo, 10), [0, 0, 0], 0.05),
    sky: DARK_SKY,
    sun: sunFrom(E, pair.wi),
    fiber: material({ hair: pair.hair as JsonObject }),
    card: box([4, 4, 0.001], [0, 0, 0], 'fiber'),
  });
}

const FURNACE_HAIRS: HairField[] = [{ melanin: 0 }, { melanin: 0, redness: 0.5, roughness: 0.15, azimuthal_roughness: 0.2, tilt: 4 }];
const FURNACE_VIEWS: [number, number][] = [[0, 90], [40, 60], [-50, 120]];
const furnaceDocs = (): { name: string; doc: JsonObject }[] =>
  FURNACE_HAIRS.flatMap((hair, h) => FURNACE_VIEWS.map(([theta, phi], v) => {
    const name = `furnace-${h * FURNACE_VIEWS.length + v}`;
    return {
      name, doc: sessionDoc(name, FURNACE_SIZE, {
        cam: ortho(away(fromAngles(theta, phi), 10), [0, 0, 0], 0.1),
        sky: FURNACE_SKY,
        fiber: material({ hair: hair as JsonObject }),
        card: box([0.06, 0.06, 0.001], [0, 0, 0], 'fiber'),
      }),
    };
  }));

function drawLinear(bin: string, out: string, docs: { name: string; doc: JsonObject; size: [number, number] }[], planted?: GpuPlanted) {
  const replies = runGpu(bin, out, docs.map((d) => view3dCall({ doc: writeJson(out, d.name, d.doc), size: d.size, targets: ['linear'] })), planted);
  return replies.map((r, i) => readLinear(out, r, docs[i]!.size, docs[i]!.name));
}

function furnaceFailures(bin: string, out: string, planted?: GpuPlanted): string[] {
  const docs = furnaceDocs();
  const images = drawLinear(bin, out, docs.map((d) => ({ ...d, size: FURNACE_SIZE })), planted);
  const failures: string[] = [];
  images.forEach((img, i) => {
    const name = docs[i]!.name;
    for (const [cx, cy] of [[4, 4], [60, 4], [4, 60], [60, 60]] as const) {
      for (const p of patch(img, cx, cy, 2)) for (const v of p) if (Math.abs(v - 1) > 0.01) failures.push(`${name}: the furnace's background reads ${v.toFixed(4)} near (${cx}, ${cy}), not radiance 1 within 1%`);
    }
    const card = patch(img, 32, 32, 4);
    const worst = Math.max(...card.flat());
    if (worst > 1.01) failures.push(`${name}: the hair card reflects more than it receives in the white furnace, ${worst.toFixed(4)}`);
    const m = lum(mean(card));
    if (m < 0.5) failures.push(`${name}: the white furnace barely lights the hair card, mean luminance ${m.toFixed(4)}`);
  });
  return failures;
}

function sweepDoc(name: string, hair: HairField, centre: number): { doc: JsonObject; psi: number[]; at: [number, number][] } {
  const items: Record<string, JsonObject> = {
    cam: ortho([0, 0, 10], [0, 0, 0], SWEEP_WIDTH),
    sky: DARK_SKY,
    sun: sunFrom(E, [Math.sin(rad(SWEEP_LIGHT)), 0, Math.cos(rad(SWEEP_LIGHT))]),
    fiber: material({ hair: hair as JsonObject }),
  };
  const psi: number[] = [];
  const at: [number, number][] = [];
  const half = (SWEEP_SIDE * SWEEP_SIDE - 1) / 2;
  for (let k = 0; k < SWEEP_SIDE * SWEEP_SIDE; k++) {
    const x = ((k % SWEEP_SIDE) - (SWEEP_SIDE - 1) / 2) * 0.04;
    const y = ((SWEEP_SIDE - 1) / 2 - Math.floor(k / SWEEP_SIDE)) * 0.04;
    const angle = centre + (k - half) * SWEEP_STEP;
    items[`card_${k}`] = box([0.03, 0.03, 0.0005], [x, y, 0], 'fiber', [0, angle, 0]);
    psi.push(angle);
    at.push([(x / SWEEP_WIDTH + 0.5) * SWEEP_SIZE[0], (0.5 - y / SWEEP_WIDTH) * SWEEP_SIZE[1]]);
  }
  return { doc: sessionDoc(name, SWEEP_SIZE, items), psi, at };
}

describe(`${AC[1]} the fiber lobe against a CPU reference of the published model`, () => {
  it(`${AC[1]} a hair card lit by one sun reads the CPU reference of the published fiber lobe within 2% in each channel at 64 sampled pairs of directions`, () => {
    requireMetal();
    const bin = gpu();
    const out = dir();
    const pairs = samplePairs(482, 64);
    const images = drawLinear(bin, out, pairs.map((p, k) => ({ name: `pair-${k}`, doc: pairDoc(k, p), size: PAIR_SIZE })));
    const failures: string[] = [];
    pairs.forEach((p, k) => {
      const want = fiberLobe(p.hair, p.wi, p.wo).map((x) => x * E);
      const got = mean(patch(images[k]!, 16, 16, 8));
      for (let c = 0; c < 3; c++) {
        const off = Math.abs(got[c]! - want[c]!) / want[c]!;
        if (off > 0.02) failures.push(`pair ${k} (hair ${JSON.stringify(p.hair)}, θi ${p.thetaI.toFixed(1)}°, θo ${p.thetaO.toFixed(1)}°, φ ${p.phi.toFixed(1)}°): channel ${'RGB'[c]} reads ${got[c]!.toPrecision(5)}, the reference ${want[c]!.toPrecision(5)}, ${(off * 100).toFixed(2)}% off`);
      }
    });
    none(failures, 'channels more than 2% from the reference at the 64 pairs');
  }, TIMEOUT);

  it(`${AC[1]} hair cards with no absorption stay at or under 1 in the white furnace where a planted lobe drawn over the base lobes does not, and the first highlight lies twice the tilt from the mirror direction within 0.5°`, () => {
    requireMetal();
    const bin = gpu();
    const out = dir();
    none(furnaceFailures(bin, out), 'the white furnace');
    const sweeps = [{ name: 'sweep-tilt-default', hair: { melanin: 1, roughness: 0.15 }, tilt: 2 }, { name: 'sweep-tilt-5', hair: { melanin: 1, roughness: 0.15, tilt: 5 }, tilt: 5 }];
    const built = sweeps.map((s) => ({ ...s, ...sweepDoc(s.name, s.hair, SWEEP_LIGHT / 2 - s.tilt) }));
    const images = drawLinear(bin, out, built.map((b) => ({ name: b.name, doc: b.doc, size: SWEEP_SIZE })));
    const failures: string[] = [];
    built.forEach((b, i) => {
      const values = b.at.map(([x, y]) => lum(mean(patch(images[i]!, x, y, 6))));
      const peak = peakOfLog(b.psi, values);
      const offset = highlightOffset(SWEEP_LIGHT, peak);
      expect(Math.max(...values), `${b.name}: the cards are lit`).toBeGreaterThan(0);
      if (Math.abs(offset - 2 * b.tilt) > 0.5) failures.push(`${b.name}: the first highlight lies ${offset.toFixed(3)}° from the mirror direction (cards turned ${peak.toFixed(3)}°), not ${2 * b.tilt}° within 0.5°`);
    });
    none(failures, 'the first highlight');
    failsNaming(furnaceFailures(bin, out, 'hair_lobe_over_base'), ['furnace-0', 'more than it receives'], 'the planted hair_lobe_over_base');
  }, TIMEOUT);
});
