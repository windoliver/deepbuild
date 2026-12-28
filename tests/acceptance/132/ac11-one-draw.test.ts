import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DRAWN, DRAW_FPS, LOOK, TIMEOUT, admittedErrors, arr, ask, assetsOf, bakeCall, breaksOf, checkCall, cleanBuilds, drawnWallScene, firstBreak,
  forGpu, gpu, inconclusive, none, num, obj, prebuild, show, sourceAloneScene, str, useTemp, wallAsset, type JsonObject,
} from './helpers.ts';

prebuild();
cleanBuilds();
const temp = useTemp();
const ID = CRITERIA[11];
const SIZE: [number, number] = [320, 180];

interface Drawn { frame: number; hash: string; drawn: string; draws: number }
function framesOf(reply: JsonObject | undefined, what: string): Drawn[] {
  if (reply?.['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply?.['code'], `${what} is drawn, not refused: ${show(reply).slice(0, 800)}`).toBeUndefined();
  return arr(reply!['frames'], `${what}: frames`).map((v, i) => {
    const f = obj(v, `${what}: frames[${i}]`);
    const b = obj(obj(f['breakables'] ?? {}, `${what}: frames[${i}].breakables`)[DRAWN] ?? null, `${what}: frames[${i}].breakables["${DRAWN}"]`);
    return { frame: num(f['frame'], `${what}: frames[${i}].frame`), hash: str(f['pixel_hash'], `${what}: frames[${i}].pixel_hash`), drawn: str(b['drawn'], `${what}: frames[${i}]: drawn`), draws: num(b['draws'], `${what}: frames[${i}]: draws`) };
  });
}

describe(`${ID} a 300-piece wall draws its source mesh in one draw until its first break and its pieces from that step, seeking equal to playing by pixel hash`, () => {
  it(`${ID} the wall's frames before its first break are its source mesh in one draw, pixel for pixel the mesh drawn alone; from the break's step its pieces; and seeking to the steps either side of the break equals playing`, () => {
    if (process.platform !== 'darwin') inconclusive(`the canvas draws its frames on macOS's Metal device; this is ${process.platform}`);
    const w = drawnWallScene();
    const [checked, baked] = ask([checkCall(w), bakeCall(w, 2 * DRAW_FPS, { every: 2 * DRAW_FPS })]);
    none(admittedErrors(checked, 'the shot wall\'s scene'), 'the scene\'s world is admitted');
    const b = firstBreak(breaksOf(baked, 'the shot wall'), 'the shot wall');
    expect(b, 'the wall stands intact for some frames before its first break').toBeGreaterThan(1);
    const out = temp();
    const docOf = (name: string, scene: JsonObject): string => { const p = join(out, `${name}.json`); writeFileSync(p, JSON.stringify(forGpu(scene, `${name}-132`))); return p; };
    const [wall, alone] = [docOf('shot-wall', w.scene!), docOf('source-alone', sourceAloneScene())];
    const assets = assetsOf(wallAsset());
    const view = (doc: string, from: number, frames: number): JsonObject => ({ call: 'view3d', look: LOOK, doc, size: SIZE, fps: DRAW_FPS, from, frames, assets });
    const [played, single, before, after] = gpu(out, [view(wall, 0, b + 2), view(alone, 0, 1), view(wall, b - 1, 1), view(wall, b, 1)]);
    const play = framesOf(played, 'playing the wall');
    expect(play.map((f) => f.frame), `playing draws frames 0 to ${b + 1}`).toEqual(Array.from({ length: b + 2 }, (_, i) => i));
    const source = framesOf(single, 'the source mesh alone')[0]!;
    const wrong = play.flatMap((f) => {
      if (f.frame < b && (f.drawn !== 'source' || f.draws !== 1 || f.hash !== source.hash)) return [`frame ${f.frame}, before the break at step ${b}: draws ${f.drawn} in ${f.draws} draws, pixel hash ${f.hash}, the mesh alone's ${source.hash}`];
      if (f.frame >= b && f.drawn !== 'pieces') return [`frame ${f.frame}, from the break at step ${b}: draws ${f.drawn}, not its pieces`];
      return [];
    });
    none(wrong, 'the wall draws its source mesh in one draw until its first break and its pieces from then');
    expect([framesOf(before, `seeking to step ${b - 1}`)[0]!.hash, framesOf(after, `seeking to step ${b}`)[0]!.hash], 'seeking to the steps just before and just after the break equals playing by pixel hash').toEqual([play[b - 1]!.hash, play[b]!.hash]);
  }, TIMEOUT);
});
