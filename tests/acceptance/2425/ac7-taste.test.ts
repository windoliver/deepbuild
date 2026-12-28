import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { encodeApng } from '../161/helpers.ts';
import { HOLD, WALK, recordedWalk, sha256, type Frame } from './fixtures.ts';
import { AC, TIMEOUT, deliversFrames, drawingWorld, job, none, storedWalk, walkArgs } from './helpers.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SHOWN = join(REPO, 'target', 'evidence', '2425');
const TASTE = join(REPO, 'tests', 'acceptance', '2425', 'TASTE.json');
const CRITERION = AC[7].split(' ')[1]!;
const NAME = 'walk-alone-and-held-8x.apng';
const SCALE = 8;
const GAP = 16;
const GROUND = [242, 242, 238];
const PROMPTS = { alone: 'the walker, snapped frame by frame', held: 'the walker, held' } as const;
const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

function besideAt8(left: Frame, right: Frame): Frame {
  const width = 2 * WALK.side * SCALE + GAP;
  const height = WALK.side * SCALE;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [f, fx] = x < WALK.side * SCALE ? [left, x] : x >= WALK.side * SCALE + GAP ? [right, x - WALK.side * SCALE - GAP] : [null, 0];
      const s = f ? (Math.floor(y / SCALE) * WALK.side + Math.floor(fx / SCALE)) * 4 : -1;
      rgba.set(f && f.rgba[s + 3] ? [f.rgba[s]!, f.rgba[s + 1]!, f.rgba[s + 2]!, 255] : [...GROUND, 255], (y * width + x) * 4);
    }
  }
  return { width, height, rgba };
}

describe(`${AC[7]} the walk snapped frame by frame and held, played side by side at 8 times its size, and the one taste call on it`, () => {
  it(`${AC[7]} the check run records the fixture walk snapped frame by frame (hold 0) beside the same walk held, at 8 times its size, from the job's own stored frames, and the recorded call on exactly that recording says the held walk reads as still where it should; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const w = await drawingWorld();
    const { bytes } = recordedWalk();
    deliversFrames(w, { [PROMPTS.alone]: bytes, [PROMPTS.held]: bytes });
    const alone = storedWalk(w, await job(w, walkArgs(PROMPTS.alone, { hold: 0 })), 'the walk snapped frame by frame');
    const held = storedWalk(w, await job(w, walkArgs(PROMPTS.held, { hold: HOLD })), 'the walk held');
    none([...alone.problems, ...held.problems], 'the two walks the recording shows');
    const recording = encodeApng(alone.frames.map((f, k) => besideAt8(f, held.frames[k]!)), 12);
    const hash = sha256(recording);
    mkdirSync(SHOWN, { recursive: true });
    writeFileSync(join(SHOWN, NAME), recording);
    const listed = `  target/evidence/2425/${NAME}  ${hash}  (left: hold 0, right: hold ${HOLD}; ${WALK.frames} frames at 12 fps)`;
    console.log(`${AC[7]}: the check run's recording:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach this to the PR (node scripts/evidence-media.mjs push 2425 <file>), show it to the owner\n${listed}\nand record the answer in tests/acceptance/2425/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([2425, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['recordings'] ?? {}) as Record<string, unknown>;
    if (recorded[NAME] !== hash || Object.keys(recorded).length !== 1) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other files (${JSON.stringify(recorded)}), not this run's ${NAME} ${hash}; this run's is written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says the held walk doesn't read as still where it should${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
