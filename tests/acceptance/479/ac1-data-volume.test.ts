import { describe, expect, it } from 'vitest';
import {
  AC, type GpuPlanted, type Grid, type JsonObject, assetsOf, backdrop, camera, dataVolume, failsNaming, finalCodeAt, frameAt, framesOf, hashOf, linearAt,
  none, nums, offBy, oklabRampCode, only, ramp, relOff, requireMetal, runGpu, sessionDoc, shown, srgbRampCode, useDir, useGpu, view3dCall, writeGrid, writeJson,
} from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();
const SIZE: [number, number] = [65, 65];
const CENTRE: [number, number] = [32, 32];
const WANT_T = 0.95 ** 64;
const VIEW = camera([0, 0, -2], [0, 0, 0], 30);

function constantGrid(out: string): Grid {
  return writeGrid(out, [64, 64, 64], 'u8', () => 51);
}
function constantDoc(grid: Grid, level: number, steps: number | null, extra: JsonObject = {}): JsonObject {
  return sessionDoc(`constant-${level}-${steps ?? 'bare'}`, SIZE, {
    cam: VIEW, sky: backdrop(level),
    ...(steps === null ? {} : { scan: dataVolume(grid, { window: [0, 102], ramp: ramp(0, 0.1), steps }) }),
  }, extra);
}

function transmittanceFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const grid = constantGrid(out);
  const cases: [string, number, number | null][] = [['white', 1, null], ['black', 0, null], ['white', 1, 96], ['black', 0, 96], ['white', 1, 192], ['black', 0, 192]];
  const replies = runGpu(bin(), out, cases.map(([name, level, steps]) =>
    view3dCall({ doc: writeJson(out, `${name}-${steps ?? 'bare'}`, constantDoc(grid, level, steps)), size: SIZE, assets: assetsOf(grid), targets: ['linear'] })), planted);
  const read = replies.map((r, i) => linearAt(out, only(r, `call ${i}`), SIZE, CENTRE[0], CENTRE[1], `call ${i}`));
  const [bw, bb] = [read[0]!, read[1]!];
  const failures: string[] = [];
  const seen: Record<number, number[]> = {};
  for (const [steps, w, b] of [[96, read[2]!, read[3]!], [192, read[4]!, read[5]!]] as const) {
    seen[steps] = [0, 1, 2].map((c) => (w[c]! - b[c]!) / (bw[c]! - bb[c]!));
    seen[steps]!.forEach((t, c) => {
      if (!(relOff(t, WANT_T) <= 0.01)) failures.push(`at ${steps} steps the centre ray passes ${t.toPrecision(5)} of the backdrop in channel ${c}, not 0.95^64 = ${WANT_T.toPrecision(5)} within 1%`);
    });
  }
  [0, 1, 2].forEach((c) => {
    if (!(relOff(seen[192]![c]!, seen[96]![c]!) <= 0.01)) failures.push(`at 96 and 192 steps the centre ray passes different shares in channel ${c}: ${seen[96]![c]!.toPrecision(5)} and ${seen[192]![c]!.toPrecision(5)}`);
  });
  return failures;
}

function sliceFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const grid = writeGrid(out, [65, 16, 16], 'f32', (x) => x / 64);
  const doc = sessionDoc('rising-slice', SIZE, {
    cam: VIEW, sky: backdrop(0),
    scan: dataVolume(grid, { window: [0, 1], ramp: ramp(0, 0), slice_planes: [{ normal: [0, 0, 1], offset: 0 }] }),
  });
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'slice', doc), size: SIZE, assets: assetsOf(grid), targets: ['final'] })], planted);
  const got = finalCodeAt(out, only(reply!, 'the slice'), SIZE, CENTRE[0], CENTRE[1], 'the slice');
  const want = oklabRampCode(0.5);
  return offBy(got, want) <= 1 ? [] : [`the slice at x = 0.5, pixel (${CENTRE.join(', ')}), is [${got.join(', ')}], not the OKLab midpoint of the ramp's roles [${want.join(', ')}] within 1 code value`];
}

function windowFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const grid = writeGrid(out, [16, 16, 16], 'f32', (x, y, z) => (x + y + z) / 45);
  const doc = sessionDoc('empty-window', SIZE, { cam: VIEW, sky: backdrop(0), scan: dataVolume(grid, { window: [100, 2000], ramp: ramp(0, 1) }) });
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'window', doc), size: SIZE, assets: assetsOf(grid) })], planted);
  if (reply!['code'] !== 'volume.window') return [`the window [100, 2000] over a grid measured [0, 1] is not refused with volume.window: ${shown(reply).slice(0, 400)}`];
  const failures: string[] = [];
  if (reply!['item'] !== 'scan') failures.push(`the refusal names the item ${shown(reply!['item'])}, not scan`);
  const window = nums(reply!['window'], 2, 'the refusal\'s window');
  if (window[0] !== 100 || window[1] !== 2000) failures.push(`the refusal names the window [${window.join(', ')}], not [100, 2000]`);
  const range = nums(reply!['range'], 2, 'the refusal\'s range');
  if (Math.abs(range[0]!) > 1e-6 || Math.abs(range[1]! - 1) > 1e-6) failures.push(`the refusal names the measured range [${range.join(', ')}], not [0, 1]`);
  return failures;
}

describe(`${ID} a data volume through a window and a ramp in OKLab`, () => {
  it(`${ID} the constant grid passes 0.95^64 of the backdrop along its axis within 1% at 96 and at 192 steps, and a planted march applying each step's opacity uncorrected differs between them and fails`, () => {
    requireMetal();
    none(transmittanceFailures(), 'the constant grid over a white and a black backdrop');
    failsNaming(transmittanceFailures('data_march_uncorrected_opacity'), [/at 96 and 192 steps/], '--planted data_march_uncorrected_opacity');
  }, 1_800_000);

  it(`${ID} a slice through the centre of a grid rising along x shows the OKLab midpoint of blue and yellow at x = 0.5 within 1 code value, and a planted ramp interpolated in sRGB misses it and fails`, () => {
    requireMetal();
    expect(offBy(srgbRampCode(0.5), oklabRampCode(0.5)), 'the sRGB and OKLab midpoints of the two roles lie more than 1 code value apart').toBeGreaterThan(1);
    none(sliceFailures(), 'the slice through the rising grid');
    failsNaming(sliceFailures('data_ramp_in_srgb'), ['OKLab midpoint'], '--planted data_ramp_in_srgb');
  }, 1_800_000);

  it(`${ID} the frame at t has one pixel hash seeked or played while a channel sweeps the window`, () => {
    requireMetal();
    const out = dir();
    const grid = constantGrid(out);
    const channels = { sweep: { target: 'items/scan/params/window/1', type: 'f32', keys: { k0: { t: '0s', value: 102, interp: 'linear' }, k1: { t: '4s', value: 255, interp: 'linear' } } } };
    const doc = writeJson(out, 'sweep', constantDoc(grid, 1, 96, { channels }));
    const [played, sought] = runGpu(bin(), out, [
      view3dCall({ doc, size: SIZE, assets: assetsOf(grid), frames: 13, fps: 4, capture: [0, 12] }),
      view3dCall({ doc, size: SIZE, assets: assetsOf(grid), from: 12, frames: 1, fps: 4, capture: [12] }),
    ]);
    const frames = framesOf(played!, 'played');
    const atT = hashOf(frameAt(frames, 12, 'played'), 'played');
    expect(hashOf(frameAt(frames, 0, 'played'), 'played'), 'the swept window changes the frame between 0 s and 3 s').not.toBe(atT);
    expect(hashOf(only(sought!, 'sought'), 'sought'), 'frame 12 sought has the pixel hash of frame 12 played').toBe(atT);
  }, 1_800_000);

  it(`${ID} an f32 grid in [0, 1] with window [100, 2000] is refused at check with volume.window naming the window and the measured range, and a planted check that doesn't measure the grid passes the empty window and fails`, () => {
    requireMetal();
    none(windowFailures(), 'the empty window');
    failsNaming(windowFailures('data_window_unmeasured'), ['not refused with volume.window'], '--planted data_window_unmeasured');
  }, 1_800_000);
});
