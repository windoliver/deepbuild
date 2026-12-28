import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STEPS, changedChunksByStep } from './gray-scott.ts';
import { CRITERION, SLOW, assembleGrayScott, deepGpu, runDeepGpu, torusScene, useTempDir, view3dCall, type Frame } from './helpers.ts';

const SEEKS = [
  { after: 0, to: 150 },
  { after: 150, to: 480 },
  { after: 480, to: 90 },
  { after: 91, to: STEPS - 1 },
];
const SEEN = [0, 150, 480, 90, 91, STEPS - 1];

const temp = useTempDir();
let played: Frame[] = [];
let sought: Frame[] = [];

beforeAll(() => {
  const bin = deepGpu();
  const dir = temp.make();
  const program = assembleGrayScott(dir);
  const programPath = join(dir, `${program.sha}.wasm`);
  writeFileSync(programPath, program.bytes);
  const docPath = join(dir, 'torus.json');
  writeFileSync(docPath, JSON.stringify(torusScene(program)));
  [played, sought] = runDeepGpu(bin, temp.make(), [
    view3dCall(docPath, program, programPath, STEPS, { counts: true }),
    view3dCall(docPath, program, programPath, SEEN.length, { seeks: SEEKS }),
  ]) as [Frame[], Frame[]];
}, SLOW);

afterAll(() => temp.clean());

describe('a 128 × 256 Gray-Scott on a torus, its colors written by logic', () => {
  it(`${CRITERION} writes 32,768 colors a step, and each played frame uploads only the chunks whose colors that step changed`, () => {
    const expected = changedChunksByStep(STEPS);
    expect(played.map((f) => f.frame), 'the call plays frames 0 to 599 in order').toEqual(expected.map((_, n) => n));
    const wrong = played
      .filter((f, n) => JSON.stringify(f.uploads) !== JSON.stringify(expected[n]))
      .map((f) => `frame ${f.frame}: uploaded chunks ${JSON.stringify(f.uploads)}, the chunks whose colors changed ${JSON.stringify(expected[f.frame])}`);
    expect(wrong, `${CRITERION}: frames whose uploads differ from the changed chunks:\n  ${wrong.slice(0, 20).join('\n  ')}`).toEqual([]);
  }, SLOW);

  it(`${CRITERION} a frame reached by seeking forward and back draws the pixel hash the same frame draws played straight`, () => {
    expect(sought.map((f) => f.frame), 'the seeks reach their frames in order').toEqual(SEEN);
    const wrong = sought
      .map((f) => ({ f, straight: played.find((p) => p.frame === f.frame) }))
      .filter(({ f, straight }) => f.hash === null || f.hash !== straight?.hash)
      .map(({ f, straight }) => `frame ${f.frame}: sought ${f.hash}, played ${straight?.hash}`);
    expect(wrong, `${CRITERION}: frames whose sought pixel hash differs from the played one:\n  ${wrong.join('\n  ')}`).toEqual([]);
  }, SLOW);
});
