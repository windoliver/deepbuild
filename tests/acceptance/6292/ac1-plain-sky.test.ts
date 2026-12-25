import { describe, expect, it } from 'vitest';
import {
  AC, MATCH, TIMEOUT, box, drawn, expectMatched, finalCall, frameOf, idsOf, linearOf, matte, none, pictureOf, pixelsWhere, realtimeCall, refusedByMatch, sceneDoc, shown, useDir, useGpu,
  type JsonObject, type Size, type V3,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [160, 240];
const SAMPLES = 256;
const SKY = 'evening_sky';
const AMBIENT: V3 = [0.1, 0.2, 0.4];
const ALBEDO = 0.5;
const eveningField = (): JsonObject => sceneDoc('evening-field', SIZE, {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 1.5, 4], target: [0, 1.9, 0], fov: 50, near: 0.05, far: 100 } },
  [SKY]: { kind: 'sky@1', params: { top: [0.9, 0.5, 0.2, 1], low: [0.5, 0.9, 0.7, 1], ambient_top: AMBIENT, ambient_low: AMBIENT } },
  soil: matte([ALBEDO, ALBEDO, ALBEDO]),
  field: box([20, 0.1, 20], [0, -0.05, -2], 'soil'),
});

function skyFailures(out: string, final: JsonObject, realtime: JsonObject): string[] {
  const frame = frameOf(final, 'the final'); const ids = idsOf(out, frame, SIZE, 'the final');
  const [traced, raster] = [pictureOf(out, frame, SIZE, 'the final'), pictureOf(out, frameOf(realtime, 'the real-time frame'), SIZE, 'the real-time frame')];
  const sky = pixelsWhere(SIZE, (x, y) => [null, SKY].includes(ids(x, y)));
  expect(sky.length, 'the sky fills over half of the final').toBeGreaterThan((SIZE[0] * SIZE[1]) / 2);
  const off = sky.filter(([x, y]) => traced(x, y).some((v, c) => Math.abs(v - raster(x, y)[c]!) > 2));
  const [x, y] = off[off.length >> 1] ?? [0, 0];
  return off.length <= sky.length * 0.01 ? [] : [`${SKY}: ${off.length} of ${sky.length} sky pixels are over 2 code values off, as at (${x}, ${y}): ${shown(traced(x, y))} for ${shown(raster(x, y))}`];
}
function groundFailures(out: string, final: JsonObject): string[] {
  const frame = frameOf(final, 'the final'); const ids = idsOf(out, frame, SIZE, 'the final'); const linear = linearOf(out, frame, SIZE, 'the final');
  const ground = pixelsWhere(SIZE, (x, y) => y >= 2 && ids(x, y) === 'field' && ids(x, y - 2) === 'field');
  expect(ground.length, 'the field fills over a fifth of the final').toBeGreaterThan((SIZE[0] * SIZE[1]) / 5);
  return AMBIENT.flatMap((ambient, c) => {
    const mean = ground.reduce((sum, [x, y]) => sum + linear(x, y)[c]!, 0) / ground.length; const expected = ALBEDO * ambient;
    return Math.abs(mean / expected - 1) <= 0.01 ? [] : [`field: its mean ${'rgb'[c]} is ${mean}, not the ${expected} a matte ground of ${ALBEDO} takes from an ambient light of ${ambient}`];
  });
}

describe(`${AC[1]} a final shows the sky the real-time frame shows and lights the scene with its ambient colors`, () => {
  it(`${AC[1]} the final's sky is the real-time frame's within 2 code values on 99% of its pixels, the ground keeps the ambient light, and final.match passes`, () => {
    const out = dir(); const doc = eveningField();
    const [realtime, final] = drawn(gpu(), out, [realtimeCall(out, doc, SIZE), finalCall(out, doc, SIZE, SAMPLES)]) as [JsonObject, JsonObject];
    expectMatched(final, 'field', 'the final of the evening field');
    none([...skyFailures(out, final, realtime), ...groundFailures(out, final)], 'the final of the evening field');
  }, TIMEOUT);

  it(`${AC[1]} planted final_sky_shows_ambient is refused by final.match, which names the sky, and its picture's sky is off the real-time frame's`, () => {
    const out = dir(); const doc = eveningField();
    const calls = [realtimeCall(out, doc, SIZE), finalCall(out, doc, SIZE, SAMPLES), finalCall(out, doc, SIZE, SAMPLES, { ...MATCH, exposure: 16 })];
    const [realtime, refused, letThrough] = drawn(gpu(), out, calls, 'final_sky_shows_ambient') as [JsonObject, JsonObject, JsonObject];
    const issues = refusedByMatch(refused, 'a final whose sky shows the ambient colors');
    expect(issues.filter((i) => i.item === SKY && i.ev < -MATCH.exposure).length, `final.match names ${SKY} and how much darker it is: ${shown(issues)}`).toBeGreaterThan(0);
    expect(skyFailures(out, letThrough, realtime).join('\n'), 'the reading of the sky\'s pixels names the sky').toContain(SKY);
    none(groundFailures(out, letThrough), 'the planted tracer lights the ground as the true one does');
  }, TIMEOUT);
});
