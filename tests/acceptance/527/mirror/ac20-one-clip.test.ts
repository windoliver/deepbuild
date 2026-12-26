import { describe, it } from 'vitest';
import { characterGlb } from './character.ts';
import {
  AC20, MIRRORED, TIMEOUT, WALKER, atFrame, failsNaming, frameAt, framesOf, none, requireMetal, rigIn, runGpu, useBin, useDir, valueOf, view3d, writeScene,
  type JsonObject, type Rig,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 10;
const FRAMES = 20;
const KEY = /^[0-9a-f]{32}$/;
const ITEMS = [WALKER, MIRRORED];

function clipCount(rig: Rig, reply: JsonObject, program: string): string[] {
  const rows = framesOf(reply, program);
  const keys = new Set<string>();
  const failures: string[] = [];
  for (let n = 0; n < FRAMES; n++) {
    for (const item of ITEMS) {
      const v = valueOf(frameAt(rows, n, program), `items/${item}/clips`, program);
      const listed = Array.isArray(v) ? v.map((e) => (e !== null && typeof e === 'object' && !Array.isArray(e) ? e['key'] : undefined)) : [];
      if (listed.length === 0 || !listed.every((k) => typeof k === 'string' && KEY.test(k))) failures.push(`${program}: ${atFrame(n, FPS)}: ${item}'s clips read ${JSON.stringify(v)}, not a list of clips each with its content key`);
      for (const k of listed) if (typeof k === 'string') keys.add(k);
    }
  }
  if (keys.size !== 1) failures.push(`${program}: the document's content keys list ${keys.size} clips, not one, for one clip asset ${rig.asset.sha.slice(0, 12)} placed as written and mirrored: ${[...keys].join(', ')}`);
  return failures;
}

describe(`${AC20} a mirrored placement adds no clip asset`, () => {
  it(`${AC20} with the walk placed as written and mirrored, the document's content keys list one clip at every sampled time; a planted job that writes a second, mirrored clip fails the count`, async () => {
    requireMetal();
    const out = dir();
    const rig = await rigIn(out, characterGlb());
    const doc = writeScene(out, 'one-clip', {
      title: 'One walk placed as written and mirrored', assetSha: rig.asset.sha, mapSha: rig.map.sha, fps: FPS,
      placed: [{ item: WALKER, clip: 'walk' }, { item: MIRRORED, clip: 'walk', mirror: true }],
    });
    const call = view3d({ doc, rig, fps: FPS, frames: FRAMES, evaluate: ITEMS.map((item) => `items/${item}/clips`) });
    none(clipCount(rig, runGpu(gpu(), out, [call])[0]!, 'the program'), 'the clips the document plays');
    failsNaming(clipCount(rig, runGpu(gpu(), out, [call], 'mirror_writes_second_clip')[0]!, 'mirror_writes_second_clip'), ['2 clips'], 'mirror_writes_second_clip');
  }, TIMEOUT);
});
