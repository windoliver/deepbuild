import { describe, expect, it } from 'vitest';
import {
  ID, MIB, TIMEOUT, bakeCall, bakedOf, buildFirst, firstCheckpointDiff, firstFrameDiff, firstStepDiff, layoutFor, logicBin, openSaveCall, openedOf,
  piece, run, savesDir, seeded, sha256, stepOf, yours, type Baked, type Entry, type FrameSpan, type JsonObject, type Opened, type Planted,
} from './helpers.ts';
import { CROWD_WRITES, FIXTURE_HZ, FIXTURE_WRITES, TEMPLATE, asksService, crowd, fixture, fixtureFields, layoutProbe, midSearch, queuesMove } from './programs.ts';

buildFirst(() => { logicBin(); });

const NEXT = 600;
const FRAMES_A_STEP = 60 / FIXTURE_HZ;
const ITEMS = ['crowd', 'fixture'];
const ARRAYS = ['pos', 'found', 'seen', 'paged', 'mirrored'].map((n) => `fixture.${n}`);
const FALLBACK = Buffer.from('a fallback picture the fixture never shows');
const EVERY_STEP = { every: 1, budget: 512 * MIB };

let builtPiece: JsonObject | undefined;
const fixturePiece = (): JsonObject => (builtPiece ??= buildPiece());
function buildPiece(): JsonObject {
  const lf = layoutFor(layoutProbe(), ['save'], FIXTURE_WRITES, FIXTURE_HZ);
  const lc = layoutFor(layoutProbe(), [], CROWD_WRITES, FIXTURE_HZ);
  return piece({
    seed: 2099, controls: ['save'], sources: { [TEMPLATE]: { shape: 'asset' } }, assets: [FALLBACK],
    items: {
      crowd: { program: crowd(lc), step_rate: FIXTURE_HZ, writes: CROWD_WRITES, checkpoint: EVERY_STEP },
      fixture: {
        program: fixture(lf), step_rate: FIXTURE_HZ, reads: ['save'], writes: FIXTURE_WRITES, checkpoint: EVERY_STEP,
        saves: { slots: 1, request: 'request' }, more: fixtureFields(sha256(FALLBACK)) as JsonObject,
      },
    },
  });
}

function pickOne(want: (k: number) => boolean, r: () => number): number {
  for (;;) { const k = 100 + Math.floor(r() * 600); if (want(k)) return k; }
}
function saveSteps(): number[] {
  const r = seeded(2099_73);
  const out = new Set<number>([pickOne(queuesMove, r), pickOne(midSearch, r), pickOne(asksService, r)]);
  while (out.size < 20) out.add(100 + Math.floor(r() * 600));
  return [...out].sort((a, b) => a - b);
}
const SAVES = saveSteps();
const TRACK: Entry[] = SAVES.map((k) => yours('save', k, 1, FIXTURE_HZ));
const END = Math.max(...SAVES) + 1 + NEXT;
const framesFrom = (k: number): FrameSpan => ({ from: k * stepOf(FIXTURE_HZ), count: NEXT * FRAMES_A_STEP, arrays: ARRAYS });

let neverQuitRun: Baked | undefined;
const neverQuit = (): Baked => (neverQuitRun ??= bakedOf(run([bakeCall(fixturePiece(), { track: TRACK, steps: END, frames: SAVES.map(framesFrom) })])[0]!, 'the never-quit run'));

function saveQuitAndReopen(k: number, planted: Planted[] = []): Opened {
  const dir = savesDir();
  const b = bakedOf(run([bakeCall(fixturePiece(), { track: TRACK, steps: k + 1, saves_dir: dir })], planted)[0]!, `the run that saves at the end of step ${k} and quits`);
  expect(b.saves.at(-1)?.step, `the newest save is the one asked at the end of step ${k}`).toBe(k + 1);
  return openedOf(run([openSaveCall(fixturePiece(), { saves_dir: dir, slot: 1, track: TRACK, steps: k + 1 + NEXT, frames: [framesFrom(k)] })], planted)[0]!, `open_save of the save at ${k + 1}`);
}

describe(`${ID} a save of a fixture with a linear write, world pages, a mirror, a service answer and a search reopens as it played`, () => {
  it(`${ID} saved at 20 seeded steps (one with a move queued, one mid-search), quit and reopened, each gives the never-quit run's full-state hashes at every checkpoint and its frames for the next 600 steps`, () => {
    expect([SAVES.some(queuesMove), SAVES.some(midSearch), SAVES.some(asksService)], `the 20 seeded steps hold one that queues a move, one mid-search and one whose service answer is unread: ${SAVES.join(', ')}`).toEqual([true, true, true]);
    const nq = neverQuit();
    SAVES.forEach((k, i) => {
      const o = saveQuitAndReopen(k);
      expect([o.step, o.via], `the save at ${k + 1} opens straight`).toEqual([k + 1, 'straight']);
      expect(firstCheckpointDiff(o.checkpoints, nq.checkpoints, ITEMS), `reopened at ${k + 1}, every checkpoint's full-state hash is the never-quit run's`).toBeNull();
      expect(o.checkpoints['fixture']?.at(-1)?.step, `reopened at ${k + 1}, the checkpoints reach step ${k + 1 + NEXT}`).toBe(k + 1 + NEXT);
      expect(firstStepDiff(o.steps, nq.steps.filter((s) => s.step > k && s.step <= k + NEXT)), `reopened at ${k + 1}, every step's hashes and arrays are the never-quit run's`).toBeNull();
      expect(o.frames[0]?.length, `reopened at ${k + 1}, the frames of the next 600 steps`).toBe(NEXT * FRAMES_A_STEP);
      expect(firstFrameDiff(o.frames[0]!, nq.frames[i]!), `reopened at ${k + 1}, every frame is the never-quit run's, bit for bit`).toBeNull();
    });
  }, TIMEOUT);

  it(`${ID} a planted save that drops the linear write's previous values (save_drops_linear_previous) blends from zero on the first frame and fails, naming the array and the frame`, () => {
    const k = SAVES[0]!;
    const o = saveQuitAndReopen(k, ['save_drops_linear_previous']);
    const nq = neverQuit();
    expect(o.frames[0]?.[0]?.arrays['fixture.pos'], 'the first frame after the open blends fixture.pos from zero').toEqual([0]);
    const d = firstFrameDiff(o.frames[0]!, nq.frames[0]!);
    expect([d?.array, d?.frame, d?.t], 'the frame comparison fails naming fixture.pos and the first frame').toEqual(['fixture.pos', 0, k * stepOf(FIXTURE_HZ)]);
  }, TIMEOUT);
});
