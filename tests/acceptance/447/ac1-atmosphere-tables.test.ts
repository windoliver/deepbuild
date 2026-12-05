import { describe, it } from 'vitest';
import {
  AC, type JsonObject, atmosphereOf, box, camera, failsNaming, framesOf, frameAt, hashOf, linearChannel, matte, none, only, physicalSky, relOff,
  requireMetal, runGpu, sessionDoc, set, sun, toward, useDir, useGpu, view3dCall, writeJson, type GpuPlanted, type V3,
} from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();
const SIZE: [number, number] = [192, 108];
const FPS = 4;

function landscape(channels?: JsonObject): JsonObject {
  return sessionDoc('sunset-field', SIZE, {
    cam: camera([0, 1.7, 0], [0, 3, 30], 70), sky: physicalSky(), ground_mat: matte(0.3),
    ground: box([400, 0.2, 400], [0, -0.1, 0], { material: 'ground_mat' }), keep: box([4, 6, 4], [3, 3, 18], { material: 'ground_mat' }),
    sun: sun(100_000, toward(40), { shadow: true }),
  }, channels ? { channels } : {});
}

const BUILT = { transmittance: [0, 4], multiple_scattering: [0, 4], sky_view: [0, 2, 3, 4] } as const;

function tableFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const doc = writeJson(out, 'field', landscape());
  const [reply] = runGpu(bin(), out, [view3dCall({
    doc, size: SIZE, frames: 6, fps: FPS, capture: 'every', atmosphere: true,
    patches: [
      { frame: 2, writer: 'agent:sess-alpha', ops: [set('cam', 'params/target', [6, 3, 30])] },
      { frame: 3, writer: 'agent:sess-alpha', ops: [set('sun', 'at/rot', toward(25))] },
      { frame: 4, writer: 'agent:sess-alpha', ops: [set('sky', 'params/rayleigh', { scattering: [5.80e-6, 13.56e-6, 33.1e-6], scale_height: 9_000 })] },
    ],
  })], planted);
  const frames = framesOf(reply!, 'the field');
  const failures: string[] = [];
  for (const [name, at] of Object.entries(BUILT)) {
    const built = [0, 1, 2, 3, 4, 5].filter((n) => atmosphereOf(frameAt(frames, n, 'the field'), 'the field').tables[name]!.built);
    if (JSON.stringify(built) !== JSON.stringify(at)) failures.push(`the ${name} table was built at frames [${built.join(', ')}], not [${at.join(', ')}]`);
  }
  return failures;
}

describe(`${ID} the atmosphere's tables, the tinted sun and seeking to sunset`, () => {
  it(`${ID} the transmittance and multiple-scattering tables rebuild only when the atmosphere's fields change, the sky view also when the sun or camera moves, and a planted program that rebuilds them every frame fails naming them`, () => {
    requireMetal();
    none(tableFailures(), 'the tables over six frames: opened, still, camera turned, sun moved, rayleigh changed, still');
    failsNaming(tableFailures('atmosphere_tables_every_frame'), ['transmittance', 'multiple_scattering'], '--planted atmosphere_tables_every_frame');
  }, 1_800_000);

  it(`${ID} the key sun shades with its illuminance times its transmittance, redder at sunset than at noon, and the sunset frame sought equals the one played to by pixel hash and reading`, () => {
    requireMetal();
    const out = dir();
    const span = 5;
    const last = span * FPS;
    const doc = writeJson(out, 'dusk', landscape({ dusk: linearChannel('items/sun/at/rot/0', -60, -2, span) }));
    const [played, sought] = runGpu(bin(), out, [
      view3dCall({ doc, size: SIZE, frames: last + 1, fps: FPS, capture: [0, last], atmosphere: true }),
      view3dCall({ doc, size: SIZE, from: last, frames: 1, fps: FPS, capture: [last], atmosphere: true }),
    ]);
    const p = framesOf(played!, 'played');
    const noon = atmosphereOf(frameAt(p, 0, 'played'), 'played').sun;
    const dusk = atmosphereOf(frameAt(p, last, 'played'), 'played').sun;
    const seek = atmosphereOf(only(sought!, 'sought'), 'sought').sun;
    const failures: string[] = [];
    for (const [name, s] of [['noon', noon], ['sunset', dusk]] as const) {
      if (s.light !== 'sun') failures.push(`${name}: the key sun reported is ${s.light}, not sun`);
      s.illuminance.forEach((e, c) => { const want = 100_000 * s.transmittance[c]!; if (!(relOff(e, want) <= 0.01)) failures.push(`${name}: channel ${c} shades with ${e.toFixed(1)} lx, not illuminance × transmittance ${want.toFixed(1)} lx`); });
    }
    const ratio = (t: V3): number => t[0] / t[2];
    if (!(ratio(dusk.transmittance) > ratio(noon.transmittance) * 1.5)) failures.push(`the sunset sun isn't redder: red/blue transmittance ${ratio(dusk.transmittance).toFixed(3)} at sunset, ${ratio(noon.transmittance).toFixed(3)} at noon`);
    if (!dusk.transmittance.every((t, c) => t < noon.transmittance[c]!)) failures.push(`the sunset transmittance ${JSON.stringify(dusk.transmittance)} isn't below noon's ${JSON.stringify(noon.transmittance)} in every channel`);
    if (JSON.stringify(seek.transmittance) !== JSON.stringify(dusk.transmittance)) failures.push(`the sought sunset's transmittance ${JSON.stringify(seek.transmittance)} differs from the played one's ${JSON.stringify(dusk.transmittance)}`);
    if (hashOf(only(sought!, 'sought'), 'sought') !== hashOf(frameAt(p, last, 'played'), 'played')) failures.push(`the sought sunset frame's pixel hash differs from the played one's`);
    none(failures, 'the tinted sun and the seek');
  }, 1_800_000);
});
