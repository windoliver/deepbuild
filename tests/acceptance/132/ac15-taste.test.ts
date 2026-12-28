import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CRITERIA, LOOK, TIMEOUT, admittedErrors, apng, arr, ask, assetsOf, beamScene, checkCall, cleanBuilds, dummyScene, evidenceDir, forGpu, gpu, inconclusive,
  none, notchedBeamAsset, num, obj, prebuild, readPng, sha256, useTemp, wallAsset, wreckingScene, type JsonObject, type On,
} from './helpers.ts';

prebuild();
cleanBuilds();
const temp = useTemp();
const ID = CRITERIA[15];
const SHOT: [number, number] = [640, 360];
const REC: [number, number] = [320, 180];
const FPS = 60;
const REC_FPS = 30;
const REC_FRAMES = 90;

describe(`${ID} one taste call on the canvas's own screenshots of the crumbling wall, the snapping beam and the falling dummy, and a recording of the wall breaking`, () => {
  it(`${ID} the three screenshots and the wall's recording come from the canvas's own frames, and the recorded taste call says they look right`, () => {
    const scenes: [string, On, number][] = [['crumbling-wall', wreckingScene(FPS), 60], ['snapping-beam', beamScene(FPS), 30], ['falling-dummy', dummyScene(FPS), 120]];
    none(ask(scenes.map(([, w]) => checkCall(w))).flatMap((r, i) => admittedErrors(r, scenes[i]![0])), 'each scene\'s world is admitted');
    if (process.platform !== 'darwin') inconclusive(`the canvas draws its frames on macOS's Metal device; this is ${process.platform}`);
    const out = temp();
    const assets = assetsOf(wallAsset(), notchedBeamAsset());
    const docs = scenes.map(([name, w]) => { const p = join(out, `${name}.json`); writeFileSync(p, JSON.stringify(forGpu(w.scene!, `${name}-132`))); return p; });
    const replies = gpu(out, [
      ...scenes.map(([, , at], i) => ({ call: 'view3d', look: LOOK, doc: docs[i]!, size: SHOT, fps: FPS, from: at, frames: 1, capture: [at], targets: ['final'], assets })),
      { call: 'view3d', look: LOOK, doc: docs[0]!, size: REC, fps: REC_FPS, from: 0, frames: REC_FRAMES, capture: 'every', targets: ['final'], assets },
    ]);
    const framesOf = (reply: JsonObject, what: string): JsonObject[] => {
      if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
      expect(reply['code'], `${what} is drawn, not refused: ${JSON.stringify(reply).slice(0, 800)}`).toBeUndefined();
      return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
    };
    const keep = evidenceDir();
    mkdirSync(keep, { recursive: true });
    const screenshots = scenes.map(([name, , at], k) => {
      const shot = framesOf(replies[k]!, `${name}: the screenshot`).find((f) => f['frame'] === at);
      expect(shot, `${name}: the screenshot's frame ${at} is in the reply`).toBeDefined();
      const png = readPng(out, shot!['final'], `${name}: the screenshot`);
      const file = join(keep, `${name}-${sha256(png)}.png`);
      writeFileSync(file, png);
      console.log(`for the taste call: ${file}`);
      return sha256(png);
    });
    const frames = framesOf(replies[3]!, 'the wall breaking: the recording');
    expect(frames.map((f) => num(f['frame'], 'a recording frame')), `the recording holds frames 0 to ${REC_FRAMES - 1}`).toEqual(Array.from({ length: REC_FRAMES }, (_, i) => i));
    const anim = apng(frames.map((f) => readPng(out, f['final'], `the recording's frame ${String(f['frame'])}`)), REC_FPS, 'the wall breaking');
    const recFile = join(keep, `crumbling-wall-breaking-${sha256(anim)}.apng`);
    writeFileSync(recFile, anim);
    console.log(`for the taste call: ${recFile}`);
    const recordings = [sha256(anim)];

    const path = process.env['DEEPBUILD_TASTE_132'];
    const files = `screenshots ${screenshots.join(', ')}; recording ${recordings.join(', ')}`;
    if (!path || !existsSync(path)) inconclusive(`no taste call is recorded on these files (${files}); record yours in a file named by DEEPBUILD_TASTE_132`);
    const record = JSON.parse(readFileSync(path, 'utf8')) as { criterion?: string; by?: string; screenshots?: string[]; recordings?: string[]; call?: string };
    const same = (a: string[] | undefined, b: string[]): boolean => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...b].sort());
    if (record.criterion !== ID || record.by !== 'you' || !same(record.screenshots, screenshots) || !same(record.recordings, recordings)) {
      inconclusive(`the recorded taste call at ${path} isn't yours on these files (${files})`);
    }
    expect(record.call, 'your taste call').toBe('looks_right');
  }, TIMEOUT);
});
