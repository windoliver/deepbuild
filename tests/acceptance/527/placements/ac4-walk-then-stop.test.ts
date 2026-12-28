import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, contactIssues, contactsRows, missingFrames, none, place, putEvidence, readAll, refusedBefore, requireMetal, sceneDoc, shown, tilde,
  useBin, useDir, view3d, worldOf, worldPath, writeAsset, writeDoc, type JsonObject,
} from './helpers.ts';
import {
  PATH, PATH_END, PATH_LENGTH, STOP_SPAN_S, WALK_REPEATS, activeLeg, arcLengthOf, atSpeed, clipOf, fromClip, legSpan, pathItem, slidesOf, walkerGlb, type Leg,
} from './walker.ts';

const FPS = 96;
const FRAMES = 500;
const HANDOFF_S = 3;
const REST_FROM_S = 5;
const STOP_CONSTANT_SPEED = 1.4;

const along = (extra: JsonObject = {}): JsonObject => ({ along: { curve: 'path', ...extra } });
const walkThenStop = (sha: string, stop: JsonObject): JsonObject => sceneDoc({
  title: 'A walk along a 6 m curve into a stop', span: `${HANDOFF_S + STOP_SPAN_S}s`, fps: FPS, rig: { sha },
  clips: { walk: 'walk', stop: 'stop' },
  items: { path: pathItem() },
  placements: {
    walking: place('walk', { repeat: { count: WALK_REPEATS, mode: 'wrap' }, root: along() }),
    stopping: place('stop', { start: `${HANDOFF_S}s`, root: stop }),
  },
});

function legsOf(glb: Buffer, constant: boolean): Leg[] {
  const walk = fromClip(clipOf(glb, 'walk'), 0, WALK_REPEATS, 0);
  const from = walk.travelAt(HANDOFF_S - 1e-9);
  const stop = constant ? atSpeed(clipOf(glb, 'stop'), HANDOFF_S, 1, from, STOP_CONSTANT_SPEED) : fromClip(clipOf(glb, 'stop'), HANDOFF_S, 1, from);
  return [walk, stop];
}

describe(`${AC[4]} a walk along a 6 m curve, then a stop clip that continues from it`, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();

  it(`${AC[4]} the walk at the default from_clip speed and the stop with the default start: continue keep the item's arc length within 1 mm of the clips' summed root travel at 500 sampled times and bring it to rest within 1 cm of the curve's end`, () => {
    requireMetal();
    const glb = walkerGlb();
    const legs = legsOf(glb, false);
    expect(Math.abs(PATH.L - PATH_LENGTH), 'the fixture: the curve is 6 m long').toBeLessThan(1e-9);
    expect(legs[1]!.travelAt(REST_FROM_S), 'the fixture: the walk and the stop travel 6 m in all').toBeCloseTo(PATH_LENGTH, 9);
    expect(legSpan(legs[0]!), 'the fixture: the walk ends at the handoff').toBe(HANDOFF_S);
    const file = writeAsset(dir(), glb);
    const doc = writeDoc(dir(), 'walk-then-stop', walkThenStop(file.sha, along()));
    const [r] = readAll(gpu(), dir(), [view3d({ doc, files: [file], evaluate: [worldPath('hips')], frames: FRAMES, fps: FPS })]);
    const failures = [...refusedBefore(r!, 'the walk and stop'), ...missingFrames(r!, Array.from({ length: FRAMES }, (_, n) => n), 'the walk and stop')];
    for (const f of r!.frames ?? []) {
      const t = f.frame / FPS;
      const at = `t = ${t.toFixed(4)} s (frame ${f.frame})`;
      const hips = worldOf(f, 'hips');
      if (!hips) { failures.push(`walker#hips at ${at}: its world reads ${JSON.stringify(f.values[worldPath('hips')])}, not 16 numbers`); continue; }
      const want = activeLeg(legs, t)!.travelAt(t);
      const got = arcLengthOf([hips[12]!, 0, hips[14]!]);
      if (!(Math.abs(got - want) <= 1e-3)) failures.push(`the item at ${at}: its arc length reads ${got.toFixed(6)} m, the clips' summed root travel is ${want.toFixed(6)} m`);
      if (t >= REST_FROM_S) {
        const off = Math.hypot(hips[12]! - PATH_END[0], hips[14]! - PATH_END[2]);
        if (!(off <= 0.01)) failures.push(`the item at ${at}, after the stop's root comes to rest: ${off.toFixed(5)} m from the curve's end`);
      }
    }
    none(failures, 'the item along the curve against the clips\' summed root travel');
  }, TIMEOUT);

  it(`${AC[4]} animation.contacts at 5 cm/s passes the walk and the stop across the handoff, while the same stop at a constant speed of 1.4 m/s fails it naming the planted foot foot_r`, () => {
    const glb = walkerGlb();
    expect(slidesOf(legsOf(glb, false), FPS, FRAMES), 'the fixture: no foot under 3 cm moves faster than 5 cm/s across the walk, the handoff and the stop').toEqual([]);
    const sliding = slidesOf(legsOf(glb, true), FPS, FRAMES);
    expect(sliding.find((s) => s.frame / FPS >= HANDOFF_S)?.foot, 'the fixture: at a constant 1.4 m/s the stop first slides foot_r, planted at the handoff').toBe('foot_r');
    const evidence = dir();
    const sha = putEvidence(evidence, glb);
    const [clean, constant] = contactsRows(show(), evidence, [walkThenStop(sha, along()), walkThenStop(sha, along({ speed: STOP_CONSTANT_SPEED }))]);
    const failures: string[] = [];
    if (clean!.result !== 'PASS' || contactIssues(clean!).length) failures.push(`the walk and the stop at from_clip: ${clean!.result}, raising ${tilde(JSON.stringify(contactIssues(clean!))).slice(0, 600)}; blocked ${tilde(shown(clean!.blocked)).slice(0, 400)}`);
    if (constant!.result !== 'FAIL') failures.push(`the stop at a constant 1.4 m/s: ${constant!.result}, not FAIL; blocked ${tilde(shown(constant!.blocked)).slice(0, 400)}`);
    const named = contactIssues(constant!).filter((i) => JSON.stringify(i).includes('foot_r'));
    if (!named.length) failures.push(`the stop at a constant 1.4 m/s raises no animation.contacts issue naming foot_r: ${tilde(JSON.stringify(contactIssues(constant!))).slice(0, 600)}`);
    none(failures, 'animation.contacts on the walk into the stop');
  }, TIMEOUT);
});
