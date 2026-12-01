import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  LOOKS, TEST_MS, boundStates, decodedPng, drawn, gpuBinary, legendProblems, markProblems, metalMac, named, packCopy, printPack, scene, settle, shippedStatus, tag,
  tempDir, underLease,
} from './helpers.mjs';

const TAG = tag(3);
const DEEP = ['3d'];

async function sceneUnderEachLooksSeparations() {
  const pack = printPack();
  settle(TAG, pack.problems);
  settle(TAG, LOOKS.filter((id) => !Array.isArray(pack.looks[id].separations) || pack.looks[id].separations.length === 0).map((id) => `${id} carries no separations, so it shows nothing about status under them`));
  metalMac('a status color');
  const bin = gpuBinary();
  const dir = tempDir('status');
  const bare = packCopy((manifest) => { for (const id of LOOKS) manifest.looks[id].separations = []; });
  try {
    const { shipped, unseparated } = await underLease('the scene with its status marks', async () => ({
      shipped: await drawn(bin, dir.dir, LOOKS, { dims: DEEP, what: 'the 3D scene in every print@1 look' }),
      unseparated: await drawn(bin, dir.dir, LOOKS, { dir: bare.dir, dims: DEEP, what: 'the 3D scene in every print@1 look, its separations taken out' }),
    }));
    const problems = [...shipped.problems, ...unseparated.problems.map((p) => `BLOCKED: with the separations taken out, ${p}`)];
    const frames = [];
    for (const look of LOOKS) {
      const frame = shipped.at(look, '3d');
      if (!frame) continue;
      if (unseparated.at(look, '3d')?.hash === frame.hash) problems.push(`${named(look, '3d')}: its separations print nothing in this frame, which hashes as the look with none, so it shows nothing about status under them`);
      frames.push({ look, reply: frame.reply, image: decodedPng(readFileSync(frame.png)) });
    }
    return { frames, problems };
  } finally { dir.remove(); bare.remove(); }
}
let drawnOnce;
const underSeparations = () => (drawnOnce ??= sceneUnderEachLooksSeparations());

test(`${TAG} status colors stay exact under every print@1 look's separations: the scene's fail and pass marks draw the shipped status colors, pixel for pixel, in each of the fourteen looks, while the separations print`, { timeout: TEST_MS }, async () => {
  const { frames, problems } = await underSeparations();
  const shared = scene();
  settle(TAG, [...problems, ...frames.flatMap((f) => markProblems(f.reply, f.image, f.look, boundStates(shared), shippedStatus()))]);
});

test(`${TAG} the legend shows whenever status colors do: under each look's separations it lists each state on screen with its glyph, its word and its exact color, and no other state`, { timeout: TEST_MS }, async () => {
  const { frames, problems } = await underSeparations();
  const shared = scene();
  settle(TAG, [...problems, ...frames.flatMap((f) => legendProblems(f.reply, f.image, f.look, boundStates(shared), shippedStatus()))]);
});
