import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, angleDeg, decodeLinear, dirOf, fixture, fixtureJson, radiance, runEnv, shProjectEquirect, sunSky, useTemp, writeFile } from './helpers.ts';

const SKY = fixtureJson('sky.json') as unknown as { azimuth: number; elevation: number; radius: number; radiance: number; sky: number };
const FORMATS = ['sky.hdr', 'sky.exr', 'sky.jpg', 'sky.ktx2'];
const THRESHOLD = '10';
const KEY = { azimuth: 120, elevation: 30, radius: 0.53 / 2, radiance: 50_000, sky: 1 };

async function integralAndSun(name: string, out: string, env: NodeJS.ProcessEnv = {}): Promise<void> {
  const decoded = await decodeLinear(fixture(name), out, env['DEEP_CODECS_PLANT']);
  const cpu = shProjectEquirect(decoded);
  const got = runEnv(['sh9', fixture(name)], env);
  expect(got['unread'], `${name} is read by the environment`).toBeUndefined();
  const sh = got['sh9'] as number[][];
  for (let c = 0; c < 3; c++) expect(Math.abs(sh[0]![c]! - cpu[0]![c]!) / cpu[0]![c]!, `${name}: prefiltered irradiance (L00 channel ${'RGB'[c]}) ${sh[0]![c]} against the CPU integral ${cpu[0]![c]} of the decoded file`).toBeLessThanOrEqual(0.01);
  const sun = runEnv(['sun', fixture(name), THRESHOLD], env)['sun'] as { toward: number[] } | null;
  expect(sun, `${name}: sun_from finds a sun`).not.toBeNull();
  const off = angleDeg(sun!.toward, dirOf(SKY.azimuth, SKY.elevation));
  expect(off, `${name}: sun_from points ${off.toFixed(3)}° off the disc`).toBeLessThanOrEqual(0.5);
}

describe(`${AC[7]} a 1,000× sun disc in four formats: irradiance as a CPU integral, sun_from at the disc; the key sun's illuminance; the clamping loader fails`, () => {
  const temp = useTemp();

  for (const name of FORMATS) {
    it(`${AC[7]} ${name}: the first spherical-harmonic coefficient equals a CPU integral of the decoded file within 1% and sun_from lies within 0.5° of the disc`, async () => {
      await integralAndSun(name, join(temp(), 'out'));
    });
  }

  it(`${AC[7]} a 0.53° disc of radiance 50,000 at elevation 30° on a uniform sky of 1 gives the key sun its illuminance within 1% and its direction within 0.1°`, () => {
    const dir = temp();
    const path = writeFile(dir, 'key-sun.hdr', radiance(4096, 2048, sunSky(4096, 2048, KEY, 16)));
    const sun = runEnv(['sun', path, THRESHOLD])['sun'] as { toward: number[]; illuminance: number } | null;
    expect(sun, 'key-sun.hdr: sun_from finds a sun').not.toBeNull();
    const omega = 2 * Math.PI * (1 - Math.cos((KEY.radius * Math.PI) / 180));
    const want = KEY.radiance * omega;
    expect(Math.abs(sun!.illuminance - want) / want, `key-sun.hdr: illuminance ${sun!.illuminance} against ${want} (radiance × solid angle)`).toBeLessThanOrEqual(0.01);
    const off = angleDeg(sun!.toward, dirOf(KEY.azimuth, KEY.elevation));
    expect(off, `key-sun.hdr: the key sun points ${off.toFixed(4)}° off the disc`).toBeLessThanOrEqual(0.1);
  });

  it(`${AC[7]} planted hdr_clamps_to_one fails, naming the asset`, async () => {
    await expect(integralAndSun('sky.hdr', join(temp(), 'out'), { DEEP_CODECS_PLANT: 'hdr_clamps_to_one' })).rejects.toThrow(/sky\.hdr: /);
  });
});
