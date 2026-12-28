import { describe, it } from 'vitest';
import {
  AC, HALL, HALL_LOOK, HOUSE, type JsonObject, failsNaming, framesOf, frameAt, hallDoc, hashOf, houseNightDoc, linearChannel, none, only, requireMetal,
  runGpu, screenPng, useDir, useGpu, view3dCall, writeJson, writeNamed, type GpuPlanted,
} from './helpers.ts';

const ID = AC[9];
const bin = useGpu();
const dir = useDir();
const FPS = HOUSE.fps;
const AT = 25 * FPS;
const BACK_FROM = 40 * FPS;

function threeWays(name: string, doc: JsonObject, look: JsonObject, size: [number, number], assets: Record<string, string>, planted?: GpuPlanted): string[] {
  const out = dir();
  const path = writeJson(out, name, doc);
  const common = { doc: path, look, size, fps: FPS, assets, probes: true };
  const [fresh] = runGpu(bin(), out, [view3dCall({ ...common, from: AT, frames: 1, capture: [AT] })], planted);
  const [played, back] = runGpu(bin(), out, [
    view3dCall({ ...common, from: 0, frames: AT + 1, capture: [AT] }),
    view3dCall({ ...common, from: BACK_FROM, frames: 2, seeks: [{ after: BACK_FROM, to: AT }], capture: [AT] }),
  ], planted);
  const f = only(fresh!, `${name} fresh`);
  const failures: string[] = [];
  if (f.settling) failures.push(`${name}: the fresh render-back at 25 s reports settling`);
  const h = hashOf(f, `${name} fresh`);
  const p = hashOf(frameAt(framesOf(played!, `${name} played`), AT, `${name} played`), `${name} played`);
  const b = hashOf(frameAt(framesOf(back!, `${name} sought back`), AT, `${name} sought back`), `${name} sought back`);
  if (p !== h) failures.push(`${name}: the frame at 25 s after playing from 0 (${p}) differs from the fresh process's (${h})`);
  if (b !== h) failures.push(`${name}: the frame at 25 s after seeking back from 40 s (${b}) differs from the fresh process's (${h})`);
  return failures;
}

function houseFailures(): string[] {
  const out = dir();
  const screen = writeNamed(out, screenPng(), 'png');
  return threeWays('the house at night', houseNightDoc(screen.sha), HOUSE.nightLook, HOUSE.size, { [screen.sha]: screen.path });
}
function hallFailures(planted?: GpuPlanted): string[] {
  const doc = hallDoc({ id: 'hall-dusk', channels: [linearChannel('items/sun/at/rot/0', -HALL.elevation, -15, 60)] });
  return threeWays('the hall', doc, HALL_LOOK, HALL.size, {}, planted);
}

describe(`${ID} render-back reads no other frame`, () => {
  it(`${ID} the house at night at 25 s with its probes and screen light, from a fresh process, after playing from 0 and after seeking back from 40 s, has one pixel hash`, () => {
    requireMetal();
    none(houseFailures(), 'the house at night three ways');
  }, 3_600_000);

  it(`${ID} the hall with its light shafts at 25 s has one pixel hash three ways, and a march offset from the frames drawn fails naming the played frame`, () => {
    requireMetal();
    none(hallFailures(), 'the hall three ways');
    failsNaming(hallFailures('shafts_offset_from_frames_drawn'), ['after playing from 0'], '--planted shafts_offset_from_frames_drawn');
  }, 3_600_000);
});
