import { describe, it } from 'vitest';
import {
  AC, DARK_SKY, HEAD, PLAIN_LOOK, TIMEOUT, failsNaming, frameAt, framesOf, headDoc, none, offTriangles, plainSun, requireMetal, rootsOf, runGpu, str, useBin,
  useDir, writeAsset, writeJson, type JsonObject, type Planted,
} from './helpers.ts';
import { TURN_S, head, scalpAt } from './head.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const TIMES = 50;
const FPS = (TIMES - 1) / TURN_S;
const SIZE: [number, number] = [240, 240];
const character = head({ columns: 48, scalpRows: 12, faceRows: 18, strands: { count: 1000, points: 8 } });
const ORDER = Array.from({ length: TIMES }, (_, k) => (TIMES - 1 + 17 * k) % TIMES);
const SEEKS = ORDER.slice(1).map((to, k) => ({ after: ORDER[k]!, to }));

function turnCall(out: string, extra: JsonObject): JsonObject {
  const asset = writeAsset(out, character.glb);
  const doc = writeJson(out, 'turn', headDoc({ sha: asset.sha, size: SIZE, strands: true, items: { sky: DARK_SKY, sun: plainSun([-30, 30, 0]) } }));
  return { call: 'view3d', doc, look: PLAIN_LOOK, size: SIZE, fps: FPS, assets: { [asset.sha]: asset.path }, strands: [HEAD], ...extra };
}
const played = (out: string, extra: JsonObject = {}): JsonObject => turnCall(out, { frames: TIMES, capture: [], ...extra });
const sought = (out: string, extra: JsonObject = {}): JsonObject => turnCall(out, { from: ORDER[0]!, frames: TIMES, seeks: SEEKS, capture: [], ...extra });

function rootFailures(frames: JsonObject[], what: string): string[] {
  const failures: string[] = [];
  for (let n = 0; n < TIMES; n++) {
    const t = n / FPS;
    const roots = rootsOf(frameAt(frames, n, what), HEAD, `${what}: frame ${n}`);
    failures.push(...offTriangles(character, roots, scalpAt(character, t), 1e-4, `${what}: frame ${n} (t = ${t.toFixed(4)} s)`));
  }
  return failures;
}
const playedRoots = (bin: string, out: string, planted?: Planted): string[] => {
  const [reply] = runGpu(bin, out, [played(out)], planted);
  return rootFailures(framesOf(reply!, `the turn played${planted ? ` under ${planted}` : ''}`), 'played');
};

describe(`${AC[2]} strands rooted on a skinned head turning 90° in 0.5 s`, () => {
  it(`${AC[2]} every one of 1,000 strand roots stays on its scalp triangle, as the turn skins it, within 0.1 mm at 50 sampled times`, () => {
    requireMetal();
    const out = dir();
    none(playedRoots(gpu(), out), 'the strand roots against their skinned scalp triangles');
  }, TIMEOUT);

  it(`${AC[2]} the strands at each of the 50 times draw the same pixel hash and read back the same roots sought in a scrambled order as played`, () => {
    requireMetal();
    const out = dir();
    const shot: JsonObject = { capture: 'every', targets: ['final'] };
    const [p, s] = runGpu(gpu(), out, [played(out, shot), sought(out, shot)]);
    const play = framesOf(p!, 'the turn played'); const seek = framesOf(s!, 'the turn sought');
    const failures: string[] = [];
    for (let n = 0; n < TIMES; n++) {
      const a = frameAt(play, n, 'the turn played'); const b = frameAt(seek, n, 'the turn sought');
      const ra = rootsOf(a, HEAD, `played: frame ${n}`); const rb = rootsOf(b, HEAD, `sought: frame ${n}`);
      if (ra.length !== character.bindings.length) failures.push(`frame ${n}: ${ra.length} strand roots read back played, ${character.bindings.length} strands in the asset`);
      if (JSON.stringify(ra) !== JSON.stringify(rb)) failures.push(`frame ${n}: the strand roots sought differ from those played`);
      const ha = str(a['pixel_hash'], `frame ${n} played: pixel_hash`); const hb = str(b['pixel_hash'], `frame ${n} sought: pixel_hash`);
      if (ha === '' || ha !== hb) failures.push(`frame ${n}: the pixel hash played is ${ha}, sought ${hb}`);
    }
    none(failures, 'the turn sought against the turn played');
  }, TIMEOUT);

  it(`${AC[2]} the planted strand pass that reads the previous evaluated time's scalp leaves the roots off their triangles, naming the frames`, () => {
    requireMetal();
    const out = dir();
    failsNaming(playedRoots(gpu(), out, 'strands_previous_pose'), ['played: frame 1 ', 'played: frame 49 '], 'strands_previous_pose');
  }, TIMEOUT);
});
