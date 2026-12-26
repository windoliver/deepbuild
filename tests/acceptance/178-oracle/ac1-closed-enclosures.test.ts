import { describe, it } from 'vitest';
import {
  AC, DARK_SKY, TIMEOUT, ball, box, failsNaming, finalCall, fmt, frameAt, framesOf, linearOf, material, none, ortho, perspective, runFinals, sceneDoc, sub,
  useDir, useGpu, writeJson, type JsonObject, type Planted, type Size, type V3,
} from '../178/helpers.ts';

const gpu = useGpu();
const dir = useDir();

const ALBEDO = 0.47;
const EMISSION = 1 - ALBEDO;
const SHELL_RADIUS = 1.6;
const LAMP_POWER = (4 * Math.PI ** 2 * SHELL_RADIUS ** 2 * (1 - ALBEDO)) / ALBEDO;
const SIZE: Size = [40, 30];
const lambert = (extra: JsonObject): JsonObject =>
  material({ base_color: [ALBEDO, ALBEDO, ALBEDO, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0, ...extra });

function emittingRoom(): JsonObject {
  const walls: [string, V3, V3][] = [
    ['room_floor', [3, 0.1, 3.8], [0, -0.05, 0]], ['room_ceiling', [3, 0.1, 3.8], [0, 2.25, 0]],
    ['room_west', [0.1, 2.4, 3.8], [-1.45, 1.1, 0]], ['room_east', [0.1, 2.4, 3.8], [1.45, 1.1, 0]],
    ['room_north', [3, 2.4, 0.1], [0, 1.1, -1.85]], ['room_south', [3, 2.4, 0.1], [0, 1.1, 1.85]],
  ];
  return sceneDoc('closed-room', SIZE, {
    cam: perspective([0.6, 1.4, 1.1], [-0.8, 0.7, -1.3], 80), sky: DARK_SKY,
    room_lambert: lambert({ emission: [EMISSION, EMISSION, EMISSION], emission_strength: 1 }),
    ...Object.fromEntries(walls.map(([id, size, pos]) => [id, box(size, pos, 'room_lambert')])),
  });
}
function lampLitShell(): JsonObject {
  const lamp = (share: number): JsonObject => ({ kind: 'light.point@1', params: { power: LAMP_POWER * share, color: [1, 1, 1], radius: 0, range: 100 }, at: { pos: [0, 0, 0] } });
  return sceneDoc('closed-shell', SIZE, {
    cam: ortho([0.4, -0.3, 0.5], [-1, 0.4, -0.9], 0.6), sky: DARK_SKY,
    shell_lambert: lambert({ double_sided: true }),
    shell: ball(SHELL_RADIUS, [0, 0, 0], 'shell_lambert'),
    lamp_a: lamp(1 / 6), lamp_b: lamp(2 / 6), lamp_c: lamp(3 / 6),
  });
}
const ENCLOSURES: [string, JsonObject][] = [['room_lambert', emittingRoom()], ['shell_lambert', lampLitShell()]];

function enclosureMeans(planted?: Planted): string[] {
  const out = dir();
  const calls = ENCLOSURES.map(([, doc]) => finalCall(writeJson(out, String(doc['id']), doc), { path: { samples: 1024 }, size: SIZE, store: sub(out, `store-${String(doc['id'])}`) }));
  const replies = runFinals(gpu(), out, calls, planted);
  return ENCLOSURES.flatMap(([mat, doc], i) => {
    const what = `the ${String(doc['id'])}`;
    const img = linearOf(out, frameAt(framesOf(replies[i]!, what), 0, what), SIZE, what);
    return [0, 1, 2].flatMap((c) => {
      let sum = 0;
      for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) sum += img.at(x, y, c);
      const mean = sum / (SIZE[0] * SIZE[1]);
      return Math.abs(mean - 1) <= 0.01 ? [] : [`${what} (material ${mat}): the image's mean ${'rgb'[c]} reads ${fmt(mean)} against its analytic 1`];
    });
  });
}

describe(`${AC[1]} the upstream path tracer's analytic enclosures, rendered as our finals`, () => {
  it(`${AC[1]} a closed diffuse room of albedo 0.47 lit by its own emission of 0.53, and a closed diffuse sphere of albedo 0.47 lit by three point lights at its centre, each render an image mean of 1 within 1% at 1,024 samples`, () => {
    none(enclosureMeans(), 'the closed enclosures against their analytic radiance');
  }, TIMEOUT);

  it(`${AC[1]} planted path_cut_short fails both enclosures`, () => {
    failsNaming(enclosureMeans('path_cut_short'), ['room_lambert', 'shell_lambert'], 'a final whose paths are cut short');
  }, TIMEOUT);

  it(`${AC[1]} planted roulette_without_reweight fails both enclosures`, () => {
    failsNaming(enclosureMeans('roulette_without_reweight'), ['room_lambert', 'shell_lambert'], 'a final whose roulette survivors keep their weight');
  }, TIMEOUT);
});
