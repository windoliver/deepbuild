import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import * as castleSuite from '../422/helpers.ts';
import * as cutawaySuite from '../424/helpers.ts';
import * as levelSuite from '../425/helpers.ts';
import { bandDoc, levelDoc } from '../425/redraft/helpers.ts';
import { sha256, type Hashes } from './helpers.ts';

const CASTLE_ORBIT_SIZE: [number, number] = [640, 400];
const CASTLE_ORBIT_FPS = 10;
const METAL_ROUGHNESS = [0, 0.5, 1];
const BAND_ORBIT_FPS = 24;

export function fingerprintOfThisMachine(bin: string, out: string): unknown {
  const stored = join(castleSuite.GOLDEN_STORE, 'castle-t0.png');
  return castleSuite.runGpu(bin, out, [castleSuite.goldenCall('castle-t0', stored)])[0]!['fingerprint'];
}

export function draw422(bin: string, out: string): Hashes {
  const { CASTLE_FPS, CASTLE_PACKS, DARK_SKY, FURNACE_SKY, castle, drawSpheres, encodeApng, encodePng, frameAt, framesOf, readNamed, readPng, runGpu, sideBySide, sphereDoc, sun, view3dCall } = castleSuite;
  const hashes: Hashes = {};
  const c = castle();
  const orbitFrames = c.seconds * CASTLE_ORBIT_FPS;
  const [stills, orbit] = runGpu(bin, out, [
    view3dCall({ doc: c.doc, look: c.look, size: c.size, frames: Math.max(...c.samples.map((s) => s.frame)) + 1, fps: CASTLE_FPS, capture: c.samples.map((s) => s.frame), targets: ['final'], packs: CASTLE_PACKS }),
    view3dCall({ doc: c.doc, look: c.look, size: CASTLE_ORBIT_SIZE, frames: orbitFrames, fps: CASTLE_ORBIT_FPS, capture: 'every', targets: ['final'], packs: CASTLE_PACKS }),
  ]);
  for (const s of c.samples) {
    const hash = sha256(readNamed(out, frameAt(framesOf(stills!, 'the castle'), s.frame, `the castle at ${s.t}`).final, 'png', `the castle at ${s.t}`));
    hashes[`422/golden/castle-t${s.k}`] = hash;
    hashes[`422/taste/castle-t${s.k}.png`] = hash;
  }
  const turn = framesOf(orbit!, 'the castle\'s orbit');
  expect(turn.length, 'the recording holds the castle\'s whole orbit').toBe(orbitFrames);
  hashes['422/taste/castle-orbit.apng'] = sha256(encodeApng(turn.map((f) => readPng(out, f.final, `the orbit's frame ${f.frame}`)), CASTLE_ORBIT_FPS));
  const ball = (roughness: number): string => `metal_r${String(Math.round(roughness * 100)).padStart(3, '0')}`;
  const metal = (roughness: number) => ({ base_color: [1, 1, 1, 1], metallic: 1, roughness });
  const furnace = drawSpheres(bin, out, METAL_ROUGHNESS.map((r) => sphereDoc(`shot-furnace-${ball(r)}`, ball(r), metal(r), FURNACE_SKY, null)));
  const sunlit = drawSpheres(bin, out, METAL_ROUGHNESS.map((r) => sphereDoc(`shot-sun-${ball(r)}`, ball(r), metal(r), DARK_SKY, sun(1, [0, 0, 0]))));
  hashes['422/taste/furnace-metal.png'] = sha256(encodePng(sideBySide(furnace.map((d) => d.final))));
  hashes['422/taste/sunlit-metal.png'] = sha256(encodePng(sideBySide(sunlit.map((d) => d.final))));
  return hashes;
}

export function draw424(bin: string, out: string): Hashes {
  const { BEAMS_SIZE, ENGINE_SIZE, SECTION_SIZE, SHELLS_CUT, SHELLS_SIZE, beamsDoc, engineDoc, only, readNamed, runGpu, sectionCut, sectionDoc, shellsDoc, view3dCall, writeJson } = cutawaySuite;
  const calls = {
    'engine-block.png': view3dCall({ doc: writeJson(out, 'engine', engineDoc('shown', 0.3)), size: ENGINE_SIZE, targets: ['final'] }),
    'cutaway-shells.png': view3dCall({ doc: writeJson(out, 'shells', shellsDoc(0)), size: SHELLS_SIZE, targets: ['final'], cutaway: SHELLS_CUT }),
    'cutaway-section.png': view3dCall({ doc: writeJson(out, 'section', sectionDoc()), size: SECTION_SIZE, targets: ['final'], cutaway: sectionCut(0) }),
    'additive-beams.png': view3dCall({ doc: writeJson(out, 'beams', beamsDoc(0, { beams: 'add', wall: false })), size: BEAMS_SIZE, targets: ['final'] }),
  };
  const replies = runGpu(bin, out, Object.values(calls));
  return Object.fromEntries(Object.keys(calls).map((name, i) => [`424/taste/${name}`, sha256(readNamed(out, only(replies[i]!, name).final, 'png', name))]));
}

export function draw425(bin: (build: 'default' | 'test-meter') => string, out: string): Hashes {
  const { BAND_SIZE, BAND_SWEEP, LEVEL_SWEEP, LOOK, bandItems, decodePng, encodeApng, encodePng, frameAt, framesOf, liveCall, liveOf, readNamed, rockGltf, runGpu, sessionDoc, showpiece, sideBySide, simplifiedOf, view3dCall, writeJson } = levelSuite;
  type Frame3 = levelSuite.Frame3;
  const final = (f: Frame3, what: string) => decodePng(readNamed(out, f.final, 'png', what));
  const hashes: Hashes = {};

  const asset = join(out, 'rock.gltf');
  writeFileSync(asset, rockGltf());
  const rock = simplifiedOf(runGpu(bin('default'), out, [{ call: 'simplify', asset, node: 0, levels: 'auto' }])[0]!, out, 'the simplify job');
  const levels = runGpu(bin('default'), out, [view3dCall({ doc: writeJson(out, 'levels', levelDoc(rock.sha)), look: LOOK, size: BAND_SIZE, frames: LEVEL_SWEEP.leg + 1, capture: 'every', targets: ['final'], lod: true, assets: { [rock.sha]: rock.path } })]);
  const firsts = new Map<number, Frame3>();
  for (const f of framesOf(levels[0]!, 'the level sweep')) {
    const level = f.lod?.find((r) => r.item === 'rock')?.level;
    if (typeof level === 'number' && !firsts.has(level)) firsts.set(level, f);
  }
  hashes['425/taste/mesh-levels.png'] = sha256(encodePng(sideBySide([...firsts].sort(([a], [b]) => a - b).map(([level, f]) => final(f, `level ${level}`)))));

  const bands = runGpu(bin('default'), out, [view3dCall({ doc: writeJson(out, 'bands', bandDoc()), look: LOOK, size: BAND_SIZE, frames: BAND_SWEEP.leg + 1, capture: 'every', targets: ['final'], lod: true })]);
  const sweep = framesOf(bands[0]!, 'the band sweep');
  const blend = (f: Frame3) => f.lod?.find((r) => r.item === 'ball')?.blend ?? null;
  const unevenness = (f: Frame3): number => Math.abs(blend(f)!.level / blend(f)!.of - 0.5);
  const margin = sweep.filter((f) => blend(f) !== null);
  expect(margin.length, 'the band sweep has a margin frame').toBeGreaterThan(0);
  const before = frameAt(sweep, Math.max(0, margin[0]!.frame - 1), 'the band sweep');
  const middle = margin.reduce((a, f) => (unevenness(f) < unevenness(a) ? f : a));
  const after = frameAt(sweep, Math.min(BAND_SWEEP.leg, margin.at(-1)!.frame + 1), 'the band sweep');
  hashes['425/taste/band-blend.png'] = sha256(encodePng(sideBySide([before, middle, after].map((f) => final(f, `band sweep frame ${f.frame}`)))));

  const live = runGpu(bin('test-meter'), out, [liveCall({ doc: writeJson(out, 'showpiece', showpiece(true)), frames: 140, charges: [{ from: 1, gpu_ms: 5 }], capture: [100, 140] })]);
  const climb = liveOf(live[0]!, 'the climbing live view');
  hashes['425/taste/ladder-climb.png'] = sha256(encodePng(sideBySide([100, 140].map((n) => decodePng(readNamed(out, climb.views.find((v) => v.frame === n)?.final ?? null, 'png', `the live view at frame ${n}`))))));

  const items = bandItems();
  items['cam'] = { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 0, elevation: 14, distance: 6 }, fov: 40, near: 0.1, far: 200 } };
  const orbitDoc = sessionDoc('orbit-425', BAND_SIZE, items, { channels: {
    turn: { target: 'items/cam/params/orbit/azimuth', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '4s', value: 180, interp: 'linear' } } },
    zoom: { target: 'items/cam/params/orbit/distance', type: 'f32', keys: { k0: { t: '0s', value: 6, interp: 'linear' }, k1: { t: '2s', value: 30, interp: 'linear' }, k2: { t: '4s', value: 6, interp: 'linear' } } },
  } });
  const orbit = runGpu(bin('default'), out, [{ ...view3dCall({ doc: writeJson(out, 'orbit', orbitDoc), look: LOOK, size: BAND_SIZE, frames: 4 * BAND_ORBIT_FPS + 1, capture: 'every', targets: ['final'] }), fps: BAND_ORBIT_FPS }]);
  hashes['425/taste/orbit-zoom.apng'] = sha256(encodeApng(framesOf(orbit[0]!, 'the orbit and zoom').map((f) => final(f, `the orbit's frame ${f.frame}`)), BAND_ORBIT_FPS));
  return hashes;
}
