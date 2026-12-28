import { describe, expect, it } from 'vitest';
import { INSTANCER, STREET_SIZE, crowdItems, sessionDoc, street, type JsonObject } from './fixtures.ts';
import { drawProblems, movingProblems, stillProblems } from './judge.ts';
import { STANDING, STRIDING, type Herd } from './programs.ts';
import { AC, TIMEOUT, framesOf, hashOf, none, programOf, putAssets, runGpu, useBins, useOut, view3d, writeJson } from './helpers.ts';

const ID = AC[2];
const bin = useBins(['deep-gpu']);
const out = useOut();
const FPS = 4;
const FROM = 5;
const COUNT = 4;

describe(`${ID} a still scene draws nothing`, () => {
  it(`${ID} a still scene draws nothing: a crowd standing on a prototype that is no sequence encodes, builds, writes and uploads nothing after its first frame, while the same crowd on its walk draws a new picture every frame`, () => {
    const dir = out();
    const call = (h: Herd): JsonObject => {
      const program = programOf(h);
      const doc = sessionDoc(h.name, STREET_SIZE, crowdItems(h, program.sha, { camera: street(), bands: true, stand: true }), { budget: { class: 'showpiece' } });
      return view3d({ doc: writeJson(dir, h.name, doc), size: STREET_SIZE, fps: FPS, from: FROM, frames: COUNT, counts: true, assets: putAssets(dir, program) });
    };
    const [standing, striding] = runGpu(bin('deep-gpu'), dir, [call(STANDING), call(STRIDING)], `${ID} the crowd standing and walking`);
    const still = framesOf(standing!, 'the crowd standing');
    const moving = framesOf(striding!, 'the crowd walking');
    expect([still.length, moving.length], `each crowd is drawn for ${COUNT} frames from ${FROM / FPS} s`).toEqual([COUNT, COUNT]);
    const stood = new Set(still.map(hashOf));
    none([
      ...drawProblems(still[0]!['draws'], INSTANCER, 1, Infinity),
      ...(stood.size === 1 && !stood.has(null) ? [] : [`the crowd standing draws ${stood.size} pictures over ${COUNT} frames, not one`]),
      ...(stood.has(hashOf(moving[0]!)) ? ['the crowd standing and the crowd walking draw the same picture: neither draws its own prototype'] : []),
      ...stillProblems(still.map((f) => ({ frame: Number(f['frame']), encoded: f['encoded'], meshes_built: f['meshes_built'], instances_written: f['instances_written'], element_uploads: f['element_uploads'] }))),
      ...movingProblems('the crowd walking', moving.map(hashOf)),
    ], 'the standing crowd draws once and then nothing, and the walking crowd draws every frame');
  }, TIMEOUT);
});
