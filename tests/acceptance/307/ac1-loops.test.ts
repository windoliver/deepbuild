import { describe, expect, it } from 'vitest';
import {
  CLOSE_SIZE, FRAMES, FRAME_RATE, GAIT_NAMES, INSTANCER, STREET_SIZE, closeUp, crowdItems, fixtureProblems, markAt, sequenceItemDoc, sessionDoc, street,
  type GaitName, type JsonObject,
} from './fixtures.ts';
import { drawProblems, elementListProblems, elementProblems, movingProblems, referenceProblems, seekProblems, type References } from './judge.ts';
import { CROWD, MARK, elementOf, fractionAt, frameAt, genOf, phaseOf, posOf, protoOf, rateOf } from './programs.ts';
import {
  AC, TIMEOUT, failsNaming, frameOf, framesOf, hashOf, none, obj, programOf, putAssets, runGpu, useBins, useOut, view3d, writeJson, type Planted,
} from './helpers.ts';

const ID = AC[1];
const bin = useBins(['deep-gpu']);
const out = useOut();
const FPS = 4;
const AT = 9;
const SECONDS = AT / FPS;
const BEFORE_SEEK = [38, 39, 40];
const OUT_OF_STEP = [1, 5, 6, 9];
const ELEMENTS = `items/${INSTANCER}/elements`;

interface Probe { slot: number; element: string; gait: GaitName; wanted: number }
const probeOf = (slot: number): Probe => ({
  slot, element: elementOf(INSTANCER, slot), gait: GAIT_NAMES[protoOf(CROWD, slot)]!,
  wanted: frameAt(fractionAt(SECONDS, rateOf(slot), phaseOf(slot)), FRAMES),
});
const MARKED = probeOf(MARK);

interface Alone { calls: JsonObject[]; references: (replies: JsonObject[]) => References; close: string }
function alone(dir: string, p: Probe, assets: Record<string, string>, program: string): Alone {
  const at = posOf(CROWD, p.slot);
  const item = writeJson(dir, `${p.gait}-item-${p.slot}`, sequenceItemDoc(`${p.gait}-item-${p.slot}`, p.gait, at, true));
  const empty = writeJson(dir, `no-item-${p.slot}`, sequenceItemDoc(`no-item-${p.slot}`, p.gait, at, false));
  return {
    calls: [view3d({ doc: item, size: CLOSE_SIZE, fps: FRAME_RATE, frames: FRAMES, assets }), view3d({ doc: empty, size: CLOSE_SIZE, fps: FRAME_RATE, assets })],
    close: writeJson(dir, `crowd-close-${p.slot}`, sessionDoc(`crowd-close-${p.slot}`, CLOSE_SIZE, crowdItems(CROWD, program, { camera: closeUp(at) }))),
    references: ([shown, bare]) => {
      const what = `the ${p.gait} sequence item alone at slot ${p.slot}'s place`;
      const frames = framesOf(shown!, what);
      const r: References = { empty: hashOf(frameOf(framesOf(bare!, 'the frame with no item'), 0, 'the frame with no item')), frames: {} };
      for (let f = 0; f < FRAMES; f++) r.frames[f] = hashOf(frameOf(frames, f, what));
      none([...fixtureProblems(), ...referenceProblems(r, p.wanted)], `${what} draws 16 frames, each another picture`);
      return r;
    },
  };
}
function crowd(dir: string): { program: string; assets: Record<string, string>; wide: string } {
  const program = programOf(CROWD);
  const wide = sessionDoc('crowd-street', STREET_SIZE, crowdItems(CROWD, program.sha, { camera: street(markAt(CROWD)[0]) }));
  return { program: program.sha, assets: putAssets(dir, program), wide: writeJson(dir, 'crowd-street', wide) };
}
const sought = (doc: string, size: [number, number], assets: Record<string, string>): JsonObject =>
  view3d({ doc, size, fps: FPS, from: BEFORE_SEEK[0]!, frames: BEFORE_SEEK.length + 1, seeks: [{ after: BEFORE_SEEK.at(-1)!, to: AT }], assets });
function afterSeek(reply: JsonObject, what: string): JsonObject {
  const frames = framesOf(reply, what);
  expect(frames.map((f) => f['frame']), `${what}: the session draws 9.5 s, 9.75 s and 10 s, then seeks back to 2.25 s`).toEqual([...BEFORE_SEEK, AT]);
  return frames.at(-1)!;
}
const AFTER = 'after the seek from 10 s back to 2.25 s';

describe(`${ID} loops: 100,000 slots of walk, run and idle sequences played per element by phase and rate columns from logic arrays`, () => {
  it(`${ID} 100,000 slots fed by a logic item are 100,000 elements of walk, run and idle out of step by their phase and rate columns, each sequence in one instanced draw`, () => {
    const dir = out();
    const c = crowd(dir);
    const probes = OUT_OF_STEP.map(probeOf);
    expect(new Set(probes.map((p) => p.gait)).size, 'the elements read are of walk, run and idle').toBe(GAIT_NAMES.length);
    expect(new Set([MARK, ...OUT_OF_STEP].map(rateOf)).size, 'and of four rates').toBe(4);
    const views = probes.map((p) => alone(dir, p, c.assets, c.program));
    const replies = runGpu(bin('deep-gpu'), dir, [
      view3d({ doc: c.wide, size: STREET_SIZE, fps: FPS, from: AT, counts: true, evaluate: [ELEMENTS], assets: c.assets }),
      ...views.flatMap((v) => [...v.calls, view3d({ doc: v.close, size: CLOSE_SIZE, fps: FPS, from: AT, assets: c.assets })]),
    ], `${ID} the crowd at 2.25 s`);
    const frame = frameOf(framesOf(replies[0]!, 'the crowd at 2.25 s'), AT, 'the crowd at 2.25 s');
    const values = obj(frame['values'], 'the crowd at 2.25 s: the evaluated paths (values)');
    const failures = [
      ...elementListProblems(values[ELEMENTS], INSTANCER, CROWD.slots, genOf()),
      ...drawProblems(frame['draws'], INSTANCER, GAIT_NAMES.length, GAIT_NAMES.length),
    ];
    probes.forEach((p, k) => {
      const [shown, bare, close] = replies.slice(1 + 3 * k, 4 + 3 * k);
      const drawn = hashOf(frameOf(framesOf(close!, `${p.element} alone in the frame`), AT, `${p.element} alone in the frame`));
      failures.push(...elementProblems({ element: p.element, when: `at 2.25 s (${p.gait}, phase ${phaseOf(p.slot)}, rate ${rateOf(p.slot)})`, drawn, wanted: p.wanted, references: views[k]!.references([shown!, bare!]) }));
    });
    none(failures, 'the crowd holds one element a slot, draws each sequence once, and each element stands at its own frame');
  }, TIMEOUT);

  it(`${ID} at t = 2.25 s the element with phase 0.5 and rate 1 draws frame 12 of walk (the fraction 0.75), by pixel hash the walk sequence item shown at that fraction`, () => {
    expect([MARKED.gait, phaseOf(MARK), rateOf(MARK), fractionAt(SECONDS, rateOf(MARK), phaseOf(MARK)), MARKED.wanted], `slot ${MARK}: a walker of phase 0.5 and rate 1, at the fraction (2.25 × 1 ÷ 1 + 0.5) mod 1, in frame 12`).toEqual(['walk', 0.5, 1, 0.75, 12]);
    const dir = out();
    const c = crowd(dir);
    const v = alone(dir, MARKED, c.assets, c.program);
    const [shown, bare, close] = runGpu(bin('deep-gpu'), dir, [...v.calls, view3d({ doc: v.close, size: CLOSE_SIZE, fps: FPS, from: AT, assets: c.assets })], `${ID} the element at 2.25 s`);
    const drawn = hashOf(frameOf(framesOf(close!, `${MARKED.element} alone in the frame`), AT, `${MARKED.element} alone in the frame`));
    none(elementProblems({ element: MARKED.element, when: 'at 2.25 s', drawn, wanted: MARKED.wanted, references: v.references([shown!, bare!]) }), `${MARKED.element} draws the walk sequence item's frame ${MARKED.wanted}`);
  }, TIMEOUT);

  it(`${ID} seeking from 10 s back to 2.25 s draws what playing draws`, () => {
    const dir = out();
    const c = crowd(dir);
    const v = alone(dir, MARKED, c.assets, c.program);
    const [shown, bare, close, played, wide] = runGpu(bin('deep-gpu'), dir, [
      ...v.calls,
      sought(v.close, CLOSE_SIZE, c.assets),
      view3d({ doc: c.wide, size: STREET_SIZE, fps: FPS, frames: AT + 1, assets: c.assets }),
      sought(c.wide, STREET_SIZE, c.assets),
    ], `${ID} the crowd sought and played`);
    const references = v.references([shown!, bare!]);
    const play = framesOf(played!, 'the crowd played from 0 s');
    expect(play.map((f) => f['frame']), 'the played session draws every frame from 0 s to 2.25 s').toEqual(Array.from({ length: AT + 1 }, (_, n) => n));
    const back = afterSeek(wide!, 'the crowd sought');
    none([
      ...movingProblems('the crowd played from 1.75 s to 2.25 s', play.slice(-3).map(hashOf)),
      ...movingProblems('the crowd at 10 s, then sought to 2.25 s', framesOf(wide!, 'the crowd sought').slice(-2).map(hashOf)),
      ...seekProblems('the crowd at 2.25 s', hashOf(back), hashOf(play.at(-1)!)),
      ...elementProblems({ element: MARKED.element, when: AFTER, drawn: hashOf(afterSeek(close!, `${MARKED.element} alone in the frame`)), wanted: MARKED.wanted, references }),
    ], 'a seek from 10 s back to 2.25 s draws the frame playing to 2.25 s drew');
  }, TIMEOUT);

  it(`${ID} planted cycle_advances_by_frames_drawn fails after the seek, naming the element`, () => {
    const planted: Planted = 'cycle_advances_by_frames_drawn';
    const dir = out();
    const c = crowd(dir);
    const v = alone(dir, MARKED, c.assets, c.program);
    const [shown, bare, close] = runGpu(bin('deep-gpu'), dir, [...v.calls, sought(v.close, CLOSE_SIZE, c.assets)], `${ID} the element after the seek`, planted);
    const references = v.references([shown!, bare!]);
    const drawn = hashOf(afterSeek(close!, `${MARKED.element} alone in the frame`));
    const stands = frameAt(fractionAt(BEFORE_SEEK.length / FPS, rateOf(MARK), phaseOf(MARK)), FRAMES);
    expect(stands, `${BEFORE_SEEK.length} drawn frames past its phase is another frame than t = 2.25 s gives`).not.toBe(MARKED.wanted);
    expect(drawn, `under the planted cycle ${MARKED.element} stands ${BEFORE_SEEK.length} drawn frames past its phase after the seek, at frame ${stands} of its walk`).toBe(references.frames[stands]);
    failsNaming(elementProblems({ element: MARKED.element, when: AFTER, drawn, wanted: MARKED.wanted, references }), MARKED.element, `the element's judge under ${planted}`);
  }, TIMEOUT);
});
