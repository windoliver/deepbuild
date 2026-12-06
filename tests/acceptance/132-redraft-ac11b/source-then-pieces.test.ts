import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOK, TIMEOUT, cleanBuilds, forGpu, gpu, inconclusive, prebuild, useTemp } from '../524/helpers.ts';
import { physics, type JsonObject } from '../522/helpers.ts';
import {
  CRITERION, FPS, FRACTURE_PARAMS, SIZE, STEPS, WALL_HALF, WALL_PIECES, firstBreakStep, fractureIntoStore, framesOf, sourceAloneScene, wallGlb, wallScene,
  type Shown,
} from './helpers.ts';

prebuild();
cleanBuilds();
const temp = useTemp();

describe(`${CRITERION} a breakable wall draws its source mesh in one draw until its first break and its pieces from then on`, () => {
  it(`${CRITERION} a 300-piece wall struck by a ball draws its source mesh in one draw with the pixel hash of that mesh drawn alone before its first break step, its pieces from that step on, and seeking to the steps around the break equals playing by pixel hash`, () => {
    if (process.platform !== 'darwin') inconclusive(`the canvas draws its frames on macOS's Metal device; this is ${process.platform}`);
    const store = temp();
    const asset = fractureIntoStore(store, wallGlb(WALL_HALF), FRACTURE_PARAMS);
    expect(asset.pieces, 'the fracture asset holds the wall\'s 300 pieces').toBe(WALL_PIECES);

    const scene = wallScene(asset.id);
    const [baked] = physics([{ call: 'bake', scene, world: 'lab', steps: STEPS, evidence: store }], { where: 'the breaking wall' });
    const k = firstBreakStep(baked!, 'the breaking wall\'s bake');
    expect(k, 'the breaking wall\'s bake reports a break row, whose step is the first break\'s').not.toBeNull();
    const first = k!;
    expect(first > 1 && first + 2 < STEPS, `the wall stands intact for more than one step and breaks inside the span: first break at step ${first}`).toBe(true);

    const out = temp();
    const docOf = (name: string, s: JsonObject): string => { const p = join(out, `${name}.json`); writeFileSync(p, JSON.stringify(forGpu(s, `${name}-132`))); return p; };
    const wallDoc = docOf('wall', scene);
    const aloneDoc = docOf('source-alone', sourceAloneScene(asset.source.sha));
    const view = (doc: string, from: number, frames: number): JsonObject => ({
      call: 'view3d', look: LOOK, doc, size: SIZE, fps: FPS, from, frames, capture: 'every', targets: ['final'], evidence: store, assets: { [asset.source.sha]: asset.source.path },
    });
    const played = first + 2;
    const [aloneReply, playReply] = gpu(out, [view(aloneDoc, 0, 1), view(wallDoc, 0, played)]);
    const alone = framesOf(aloneReply!, 0, 1, 'the source mesh drawn alone')[0]!;
    const play = framesOf(playReply!, 0, played, 'the breaking wall, played');

    const drawnWrong = play.flatMap((f: Shown) => {
      const want: { drawn: string; draws?: number } = f.frame < first ? { drawn: 'source', draws: 1 } : { drawn: 'pieces' };
      const got = f.breakable as JsonObject | undefined;
      const same = got !== undefined && got['drawn'] === want.drawn && (want.draws === undefined || got['draws'] === want.draws);
      return same ? [] : [`frame ${f.frame} (step ${f.frame}, first break at ${first}): breakables["lab.wall"] is ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`];
    });
    expect(drawnWrong, 'the wall draws its source mesh in one draw before the step of its first break and its pieces from that step on').toEqual([]);

    const notAlone = play.filter((f) => f.frame < first && f.pixelHash !== alone.pixelHash).map((f) => `frame ${f.frame}: pixel hash ${f.pixelHash}, the source mesh alone ${alone.pixelHash}`);
    expect(notAlone, 'each frame before the first break has the pixel hash of the source mesh drawn alone').toEqual([]);
    expect(play[first + 1]!.pixelHash, 'a step after the break the wall\'s pieces have moved: its pixels are no longer the intact mesh\'s').not.toBe(alone.pixelHash);

    const seeks = [first - 1, first, first + 1];
    const sought = gpu(out, seeks.map((n) => view(wallDoc, n, 1))).map((r, i) => framesOf(r, seeks[i]!, 1, `the breaking wall, sought to step ${seeks[i]}`)[0]!);
    const seekWrong = sought.flatMap((s) => {
      const p = play[s.frame]!;
      return s.pixelHash === p.pixelHash && JSON.stringify(s.breakable) === JSON.stringify(p.breakable)
        ? []
        : [`step ${s.frame}: seeking draws pixel hash ${s.pixelHash} with ${JSON.stringify(s.breakable)}, playing ${p.pixelHash} with ${JSON.stringify(p.breakable)}`];
    });
    expect(seekWrong, 'seeking to the steps just before and just after the break equals playing by pixel hash').toEqual([]);
  }, TIMEOUT);
});
