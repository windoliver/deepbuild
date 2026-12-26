import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, drawn, finalCall, frameOf, linearOf, none, pixelsWhere, useDir, useGpu, type JsonObject, type Planted, type Reader } from './helpers.ts';
import { CATCHER, RADIUS, SIZE, ballOn, catching, enough, meanOver, onFloor, uniformEnvironment } from './scene.ts';

const gpu = useGpu();
const dir = useDir();
const POINTS = Array.from({ length: 16 }, (_, k) => RADIUS * (0.6 + 0.1 * k));
const SUBPIXELS = [1 / 6, 3 / 6, 5 / 6];

function finalUnderTheEnvironment(kind: 'shadow' | 'shadow_and_ao', planted?: Planted): Reader {
  const out = dir(); const environment = uniformEnvironment(out);
  const doc: JsonObject = ballOn(`environment-${kind}`, { material: catching(kind), ball: [0, 0, 0], lights: {}, environment: environment.sha });
  const [reply] = drawn(gpu(), out, [finalCall(out, doc, { size: SIZE, assets: environment.assets }, { samples: 1024 })], planted);
  return linearOf(out, frameOf(reply!, `the final with ${kind}`), SIZE, `the final with ${kind}`);
}
const distanceAt = (x: number, y: number): number | null => { const p = onFloor(x, y); return p && Math.hypot(p[0], p[2]); };

function shareTheBallHides(distance: number): number {
  const [rings, sectors] = [512, 512];
  const toBall = [distance, RADIUS] as const; const reach = distance ** 2 + RADIUS ** 2;
  let hidden = 0;
  for (let i = 0; i < rings; i++) {
    const sin = Math.sqrt((i + 0.5) / rings); const cos = Math.sqrt(1 - sin * sin);
    for (let j = 0; j < sectors; j++) {
      const near = sin * Math.cos((Math.PI * (j + 0.5)) / sectors) * toBall[0] + cos * toBall[1];
      if (near > 0 && reach - near * near < RADIUS ** 2) hidden++;
    }
  }
  return hidden / (rings * sectors);
}
function failuresUnderAo(linear: Reader): string[] {
  const pixel = SIZE[0] ** -1 * 3.2;
  return POINTS.flatMap((distance) => {
    const ring = pixelsWhere(SIZE, (x, y) => { const d = distanceAt(x + 0.5, y + 0.5); return d !== null && Math.abs(d - distance) < pixel; });
    enough(ring.length, 60, `pixels ${distance} m from where the ball meets the ground`);
    const alpha = meanOver(ring, (x, y) => linear(x, y)[3]);
    const distances = ring.flatMap(([x, y]) => SUBPIXELS.flatMap((dx) => SUBPIXELS.map((dy) => distanceAt(x + dx, y + dy) ?? distance)));
    const [low, high] = [shareTheBallHides(distance + 2 * pixel), shareTheBallHides(distance - 2 * pixel)];
    const expected = distances.reduce((sum, d) => sum + low + ((high - low) * (distance + 2 * pixel - d)) / (4 * pixel), 0) / distances.length;
    return Math.abs(alpha / expected - 1) <= 0.02 ? [] : [`${CATCHER}: alpha ${alpha} for ${expected} at ${distance} m`];
  });
}
function failuresUnderShadow(linear: Reader): string[] {
  const floor = pixelsWhere(SIZE, (x, y) => onFloor(x + 0.5, y + 0.5) !== null);
  enough(floor.length, 10_000, 'pixels of the catcher');
  const off = floor.filter(([x, y]) => linear(x, y)[3] !== 0);
  return off.length ? [`${CATCHER}: ${off.length} of ${floor.length} pixels have an alpha other than 0, the highest ${Math.max(...off.map(([x, y]) => linear(x, y)[3]))}`] : [];
}

describe(`${AC[2]} a catcher under a uniform environment of radiance 1 and no light`, () => {
  it(`${AC[2]} with shadow_and_ao the alpha at 16 points out from the ball's contact is the share of the environment the ball hides, within 2%`, () => {
    none(failuresUnderAo(finalUnderTheEnvironment('shadow_and_ao')), 'the final with shadow_and_ao');
  }, TIMEOUT);

  it(`${AC[2]} with shadow the alpha is 0 on every pixel of the catcher`, () => {
    none(failuresUnderShadow(finalUnderTheEnvironment('shadow')), 'the final with shadow');
  }, TIMEOUT);

  it(`${AC[2]} planted final_shadow_catch_counts_environment darkens the catcher under shadow and fails, naming the catcher`, () => {
    expect(failuresUnderShadow(finalUnderTheEnvironment('shadow', 'final_shadow_catch_counts_environment')).join('\n'), 'the counted environment is seen').toContain(CATCHER);
  }, TIMEOUT);
});
