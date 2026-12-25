import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { BOX, HELD, look, recoilDrawnAt, recoiling, recoilProgram } from './fixtures.ts';
import { AC, arr, drawing, failsNaming, none, obj, requireMetal, runGpu, sha256, useBin, useDir, type GpuPlanted, type JsonObject } from './helpers.ts';
import { partedPoses, strayPoses, type Pose } from './judges.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const TWENTY = Array.from({ length: 20 }, (_, j) => j);
const SAMPLED = TWENTY.map((j) => 23 * j + 7);
const SHARED = { 30: TWENTY.map((j) => 5 * j), 144: TWENTY.map((j) => 24 * j) } as const;
const PLACE = `items/${HELD}/at/pos`;

function recoilCall(fps: number, from: number, frames: number, capture: readonly number[], more: JsonObject = {}): JsonObject {
  const out = dir(); const program = recoilProgram(); const sha = sha256(program); const file = join(out, `${sha}.wasm`);
  writeFileSync(file, program);
  return drawing(out, recoiling(sha), look(), { assets: { [sha]: file }, fps, from, frames, capture: [...capture], evaluate: [PLACE], targets: ['final', 'ids'], ...more });
}
function posesOf(reply: JsonObject, fps: number, wanted: readonly number[]): Pose[] {
  const frames = new Map(arr(reply['frames'], `the frames at ${fps} Hz`).map((f) => obj(f, 'a frame')).map((f) => [f['frame'], f]));
  return wanted.map((n) => {
    const frame = obj(frames.get(n), `frame ${n} at ${fps} Hz`);
    return { t: (n / fps).toFixed(4), expected: recoilDrawnAt(n, fps), at: arr(obj(frame['values'], `frame ${n}: values`)[PLACE], `frame ${n}: ${PLACE}`).map(Number), picture: `${String(frame['final'])} ${String(frame['ids'])}` };
  });
}
function atEachDisplay(planted?: GpuPlanted): string[] {
  const played = ([30, 144] as const).map((fps) => recoilCall(fps, 0, SHARED[fps].at(-1)! + 1, SHARED[fps]));
  const [slow, fast] = runGpu(gpu(), dir(), played, planted);
  return partedPoses(HELD, posesOf(slow!, 30, SHARED[30]), posesOf(fast!, 144, SHARED[144]), 'on a 30 Hz display', 'on a 144 Hz display');
}

describe(`${AC[5]} a recoil a logic item writes to a held box`, () => {
  it(`${AC[5]} at 20 sampled times the pose seeked equals the pose played, each where the linear write puts it`, () => {
    requireMetal();
    const back = [...SAMPLED].reverse();
    const [play, seek] = runGpu(gpu(), dir(), [
      recoilCall(144, 0, SAMPLED.at(-1)! + 1, SAMPLED),
      recoilCall(144, back[0]!, back.length, SAMPLED, { seeks: back.slice(1).map((to, i) => ({ after: back[i]!, to })) }),
    ]);
    const [played, seeked] = [posesOf(play!, 144, SAMPLED), posesOf(seek!, 144, SAMPLED)];
    none([
      ...(new Set(played.map((p) => p.picture)).size > 5 ? [] : [`${HELD} draws ${new Set(played.map((p) => p.picture)).size} pictures over its recoil, too few for it to move`]),
      ...strayPoses(HELD, played, 'played', BOX.at), ...partedPoses(HELD, seeked, played, 'seeked', 'played'),
    ], 'the recoil seeked and played');
  });

  it(`${AC[5]} a 30 Hz and a 144 Hz display draw one pose at each of 20 times`, () => {
    requireMetal();
    none(atEachDisplay(), 'the recoil on two displays');
  });

  it(`${AC[5]} a planted renderer that eases the recoil per frame draws other poses on the two displays, naming the box`, () => {
    requireMetal();
    failsNaming(atEachDisplay('held_eases_logic_per_frame'), HELD, 'a renderer that eases the recoil per frame');
  });
});
