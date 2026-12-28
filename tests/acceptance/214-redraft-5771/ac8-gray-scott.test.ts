import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { changedColorRunsByStep, chunksCovered, handedRuns } from '../214-redraft-5773/gray-scott.ts';
import { assembled, builtBins, drawn, SLOW, type JsonObject } from '../214-redraft-5773/helpers.ts';
import { torusScene, view3dCall } from '../214-redraft-5773/scenes.ts';
import { GRAY_SCOTT } from './reaction.ts';

const CRITERION = '#214.6c64caae';
const STEPS = 600;
const SIZE: [number, number] = [640, 360];
const SEEKS = [
  { after: 0, to: 420 },
  { after: 420, to: 75 },
  { after: 76, to: STEPS - 1 },
  { after: STEPS - 1, to: 300 },
];
const SOUGHT = [0, 420, 75, 76, STEPS - 1, 300];

interface Frame { frame: number; hash: string; uploads: number[] }
const framesOf = (frames: JsonObject[]): Frame[] =>
  frames.map((f) => ({ frame: f['frame'] as number, hash: f['pixel_hash'] as string, uploads: (f['chunk_uploads'] as Record<string, number[]> | undefined)?.['torus'] ?? [] }));

const dir = mkdtempSync(join(tmpdir(), 'deep-214-redraft-5771-ac8-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let played: Frame[] = [];
let sought: Frame[] = [];
beforeAll(() => {
  const bins = builtBins();
  const program = assembled(dir, GRAY_SCOTT);
  const doc = join(dir, 'torus.json');
  writeFileSync(doc, JSON.stringify(torusScene(program)));
  const [straight, seeking] = drawn(bins, dir, [
    view3dCall(doc, program, SIZE, { frames: STEPS, counts: true }),
    view3dCall(doc, program, SIZE, { frames: SOUGHT.length, seeks: SEEKS }),
  ]) as [JsonObject[], JsonObject[]];
  [played, sought] = [framesOf(straight), framesOf(seeking)];
}, SLOW);

describe('a 128 × 256 Gray-Scott on a torus, its 32,768 colors written by logic each step', () => {
  it(`${CRITERION} each played frame uploads exactly the chunks that its step's changed colors cover, of the 8 chunks of 4,096 colors`, () => {
    const expected = changedColorRunsByStep(STEPS).map((runs) => chunksCovered(handedRuns(runs)));
    expect(played.map((f) => f.frame), `the call plays frames 0 to ${STEPS - 1} in order`).toEqual(expected.map((_, n) => n));
    const wrong = played
      .filter((f) => JSON.stringify(f.uploads) !== JSON.stringify(expected[f.frame]))
      .map((f) => `frame ${f.frame}: uploaded ${JSON.stringify(f.uploads)}, its step changed the colors of ${JSON.stringify(expected[f.frame])}`);
    expect(wrong, `${CRITERION}: ${wrong.length} frames upload other chunks than their step's changed colors cover:\n  ${wrong.slice(0, 20).join('\n  ')}`).toEqual([]);
  }, SLOW);

  it(`${CRITERION} a frame reached by seeking forward or back draws the pixel hash it draws played straight`, () => {
    expect(sought.map((f) => f.frame), 'the seeks reach their frames in order').toEqual(SOUGHT);
    const straight = new Map(played.map((f) => [f.frame, f.hash]));
    expect(new Set(SOUGHT.map((n) => straight.get(n))).size, 'each sought frame draws its own picture when played straight').toBe(SOUGHT.length);
    const wrong = sought.filter((f) => f.hash !== straight.get(f.frame)).map((f) => `frame ${f.frame}: sought ${f.hash}, played ${straight.get(f.frame)}`);
    expect(wrong, `${CRITERION}: frames whose sought pixel hash differs from the played one:\n  ${wrong.join('\n  ')}`).toEqual([]);
  }, SLOW);
});
