import { describe, it } from 'vitest';
import {
  AC, type GpuPlanted, type JsonObject, PLAIN_LOOK, type V3, camera, failsNaming, framesOf, frameAt, hashOf, hdrImage, linearChannel, linearOf, material, none,
  num, obj, only, refusalOf, requireMetal, runGpu, sessionDoc, shown, sphere, useDir, useGpu, view3dCall, writeJson, writeNamed,
} from './helpers.ts';

const ID = AC[5];
const bin = useGpu();
const dir = useDir();
const SIZE: [number, number] = [320, 200];
const FPS = 2;
const FRAMES = 9;

const flat = (v: number) => (): V3 => [v, v, v];
const stripes = (u: number, v: number): V3 => [0.15 + 0.7 * u, 0.3 + 0.4 * Math.abs(Math.sin(6 * Math.PI * v)), 0.85 - 0.6 * v];
const checks = (u: number, v: number): V3 => ((Math.floor(u * 16) + Math.floor(v * 8)) % 2 === 0 ? [0.85, 0.2, 0.5] : [0.15, 0.75, 0.3]);

function scene(id: string, environment: JsonObject, surface: JsonObject, extra: JsonObject = {}): JsonObject {
  return sessionDoc(id, SIZE, {
    cam: camera([0, 0, 4], [0, 0, 0], 40),
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment } },
    metal: material(surface),
    ball: sphere(1, [0, 0, 0], { material: 'metal' }),
  }, extra);
}
const WHITE_METAL = { base_color: [1, 1, 1, 1], metallic: 1, roughness: 0.5 };
const MIRROR = { base_color: [1, 1, 1, 1], metallic: 1, roughness: 0 };

function uniformFailures(): string[] {
  const out = dir();
  const a = writeNamed(out, hdrImage(64, 32, flat(1)), 'hdr'); const b = writeNamed(out, hdrImage(64, 32, flat(3)), 'hdr');
  const doc = scene('crossfade-uniform', { from: a.sha, mix: { to: b.sha, by: 0.25 } }, WHITE_METAL);
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'uniform', doc), look: PLAIN_LOOK, size: SIZE, targets: ['linear'], assets: { [a.sha]: a.path, [b.sha]: b.path } })]);
  const img = linearOf(out, only(reply!, 'the white metal sphere'), SIZE, 'the white metal sphere');
  const failures: string[] = [];
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) for (let c = 0; c < 3; c++) {
    const v = img.at(x, y, c);
    if (!(Math.abs(v - 1.5) <= 0.015)) { failures.push(`pixel (${x}, ${y}) reads ${v.toFixed(4)}, not 1.5 within 1%`); if (failures.length > 20) return failures; }
  }
  return failures;
}

function mirrorFailures(): string[] {
  const out = dir();
  const a = writeNamed(out, hdrImage(256, 128, stripes), 'hdr'); const b = writeNamed(out, hdrImage(256, 128, checks), 'hdr');
  const assets = { [a.sha]: a.path, [b.sha]: b.path };
  const docs = [
    scene('mirror-mix', { from: a.sha, mix: { to: b.sha, by: 0.25 } }, MIRROR),
    scene('mirror-a', { from: a.sha }, MIRROR),
    scene('mirror-b', { from: b.sha }, MIRROR),
  ];
  const replies = runGpu(bin(), out, docs.map((d, i) => view3dCall({ doc: writeJson(out, `mirror-${i}`, d), look: PLAIN_LOOK, size: SIZE, targets: ['linear'], assets })));
  const [mix, onlyA, onlyB] = replies.map((r, i) => linearOf(out, only(r, `mirror ${i}`), SIZE, `mirror ${i}`));
  const failures: string[] = [];
  for (let y = 0; y < SIZE[1]; y++) for (let x = 0; x < SIZE[0]; x++) for (let c = 0; c < 3; c++) {
    const want = 0.75 * onlyA!.at(x, y, c) + 0.25 * onlyB!.at(x, y, c);
    const got = mix!.at(x, y, c);
    if (!(Math.abs(got - want) <= 1 / 255)) { failures.push(`pixel (${x}, ${y}) channel ${c}: the mix reads ${got.toFixed(5)}, not 0.75 A + 0.25 B = ${want.toFixed(5)} within one code value`); if (failures.length > 20) return failures; }
  }
  return failures;
}

function sweepFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const a = writeNamed(out, hdrImage(128, 64, stripes), 'hdr'); const b = writeNamed(out, hdrImage(128, 64, checks), 'hdr');
  const doc = writeJson(out, 'sweep', scene('crossfade-sweep', { from: a.sha, mix: { to: b.sha, by: 0 } }, WHITE_METAL,
    { channels: { by: linearChannel('items/sky/params/environment/mix/by', 0, 1, (FRAMES - 1) / FPS) } }));
  const common = { doc, look: PLAIN_LOOK, size: SIZE, fps: FPS, environment: true, assets: { [a.sha]: a.path, [b.sha]: b.path } };
  const at = 5;
  const [played, sought] = runGpu(bin(), out, [
    view3dCall({ ...common, from: 0, frames: FRAMES, capture: [at] }),
    view3dCall({ ...common, from: at, frames: 1, capture: [at] }),
  ], planted);
  const frames = framesOf(played!, 'the sweep');
  const failures: string[] = [];
  for (const f of frames.filter((x) => x.frame > 0)) {
    const e = obj(f.raw['environment'], `the sweep: frame ${f.frame}'s environment`);
    const n = num(e['prefilters'], `the sweep: frame ${f.frame}'s environment.prefilters`);
    if (n !== 0) failures.push(`items/sky/params/environment: frame ${f.frame} ran ${n} prefilters while by moved`);
  }
  const p = hashOf(frameAt(frames, at, 'the sweep played'), 'the sweep played');
  const s = hashOf(frameAt(framesOf(sought!, 'the sweep sought'), at, 'the sweep sought'), 'the sweep sought');
  if (p !== s) failures.push(`frame ${at} played (${p}) differs from it sought (${s})`);
  return failures;
}

describe(`${ID} two HDRs crossfade linearly by by, with nothing rebuilt while by moves`, () => {
  it(`${ID} a white metal sphere and the background read 1.5 at by 0.25 between radiances 1 and 3, a mirror sphere equals 0.75 A + 0.25 B within a code value, and sun_from with a mix is refused naming the field`, () => {
    requireMetal();
    none(uniformFailures(), 'the uniform crossfade');
    none(mirrorFailures(), 'the patterned crossfade');
    const out = dir();
    const a = writeNamed(out, hdrImage(64, 32, flat(1)), 'hdr'); const b = writeNamed(out, hdrImage(64, 32, flat(3)), 'hdr');
    const doc = scene('crossfade-sun', { from: a.sha, mix: { to: b.sha, by: 0.5 }, sun_from: { threshold: 10 } }, WHITE_METAL);
    const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'sun-from', doc), look: PLAIN_LOOK, size: SIZE, assets: { [a.sha]: a.path, [b.sha]: b.path } })]);
    const text = shown(refusalOf(reply!, 'sun_from with a mix'));
    none(text.includes('sun_from') ? [] : [`the refusal doesn't name the field sun_from: ${text}`], 'sun_from with a mix');
  }, 3_600_000);

  it(`${ID} a channel sweeping by from 0 to 1 runs no prefilter after the first frame and seeks as it plays, and a blended HDR prefiltered each frame fails naming the environment`, () => {
    requireMetal();
    none(sweepFailures(), 'the sweep');
    failsNaming(sweepFailures('mix_prefilter_blended_each_frame'), ['items/sky/params/environment'], '--planted mix_prefilter_blended_each_frame');
  }, 3_600_000);
});
