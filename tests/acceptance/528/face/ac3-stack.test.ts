import { describe, expect, it } from 'vitest';
import { FLICKS, MOUTH_TARGETS, TARGETS, faceGlb, idleAt, visemePartAt, type Occurrence, type Shape } from './face.ts';
import {
  AC, ITEM, TIMEOUT, WEIGHTS, constantChannel, failsNaming, faceDoc, frameFlicks, idlePlacement, none, readAll, refusedFailures, requireMetal,
  useBin, useDir, view3d, weightGap, weightsAt, writeAsset, writeDoc, type JsonObject, type Reading,
} from './helpers.ts';

const FPS = 16;
const SPAN_S = 4;
const SAMPLED = Array.from({ length: 50 }, (_, k) => k + 1);
const INFLUENCE = 0.75;
const SMILE = 0.6;
const AFTER_FRAME = FLICKS / 1000;
const SPOKEN: [number, Shape][] = [[0, 'A'], [2, 'B'], [4, 'C'], [7, 'D'], [9, 'E'], [12, 'F'], [15, 'G'], [18, 'H'], [21, 'C'], [24, 'D'], [28, 'A'], [31, 'E'], [33, 'B'], [36, 'F'], [40, 'H'], [43, 'G'], [46, 'D'], [49, 'A'], [56, 'X']];
const OCCURRENCES: Occurrence[] = SPOKEN.map(([n, shape]) => ({ t: frameFlicks(n, FPS) + AFTER_FRAME, shape }));

interface Stack { influence: number; idleMouth: boolean; targets: readonly string[] }
const STACKED: Stack = { influence: INFLUENCE, idleMouth: true, targets: TARGETS };
const MOUTH_LEFT_TO_VISEMES: Stack = { influence: 1, idleMouth: false, targets: MOUTH_TARGETS };

function stackFailures(r: Reading, glb: Buffer, s: Stack, what: string): string[] {
  const failures = refusedFailures(r, what);
  if (r.refused) return failures;
  const frames = new Map(r.frames.map((f) => [f.frame, f]));
  for (const n of SAMPLED) {
    const f = frames.get(n);
    const w = f ? weightsAt(f) : null;
    if (!w) { failures.push(`${what}: frame ${n} at ${(n / FPS).toFixed(4)} s reads no ${WEIGHTS}`); continue; }
    const clip = idleAt(glb, n / FPS);
    const part = visemePartAt(OCCURRENCES, frameFlicks(n, FPS))!;
    for (const target of s.targets) {
      const mouth = target in part;
      const fromClip = mouth && !s.idleMouth ? 0 : clip[target]!;
      const fromVisemes = mouth ? part[target]! * s.influence : 0;
      const fromChannel = target === 'smile' ? SMILE : 0;
      const want = fromClip + fromVisemes + fromChannel;
      if (!weightGap(w[target], want, 1e-6)) failures.push(`${what}: ${target} reads ${JSON.stringify(w[target])} at ${(n / FPS).toFixed(4)} s, not ${want.toFixed(7)} (clip ${fromClip.toFixed(7)}, viseme part ${fromVisemes.toFixed(7)}, channel ${fromChannel})`);
    }
  }
  return failures;
}

describe(`${AC[3]} an idle clip keying every weight, a smile channel at 0.6 (blend add) and a viseme bake stacked on one face`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const stacked = (idle: JsonObject, influence: number | undefined, planted?: string): { glb: Buffer; reading: Reading } => {
    const glb = faceGlb();
    const file = writeAsset(dir(), glb);
    const doc = writeDoc(dir(), 'face-stacked', faceDoc({
      title: 'A face with an idle blink, a smile and the narration\'s mouth', sha: file.sha, span: `${SPAN_S}s`, fps: FPS, occurrences: OCCURRENCES, influence,
      placements: idlePlacement(idle), channels: { smile: constantChannel('smile', SMILE, SPAN_S) },
    }));
    return { glb, reading: readAll(gpu(), dir(), [view3d({ doc, files: [file], evaluate: [WEIGHTS], from: SAMPLED[0]!, frames: SAMPLED.length, fps: FPS })], planted)[0]! };
  };

  it(`${AC[3]} the document passes check with no second_writer refusal, and at 50 sampled times every target reads its idle clip value plus its viseme part times the influence 0.75 plus its channel within 1e-6; planted weights_second_writer and visemes_ignore_influence fail`, () => {
    requireMetal();
    const glb = faceGlb();
    expect(idleAt(glb, 2)['blink'], 'the fixture: the idle clip blinks to 1 at 2 s').toBe(1);
    expect(SAMPLED.every((n) => visemePartAt(OCCURRENCES, frameFlicks(n, FPS)) !== null), 'the fixture: each sampled time is at least 60 ms after an A to H occurrence and before the next').toBe(true);
    const clean = stacked({}, INFLUENCE);
    none(stackFailures(clean.reading, clean.glb, STACKED, `${ITEM} stacked`), 'the idle, the smile channel and the visemes stacked');
    const twoWriters = stacked({}, INFLUENCE, 'weights_second_writer');
    failsNaming(stackFailures(twoWriters.reading, twoWriters.glb, STACKED, 'weights_second_writer'), ['second_writer'], 'weights_second_writer');
    const unscaled = stacked({}, INFLUENCE, 'visemes_ignore_influence');
    failsNaming(stackFailures(unscaled.reading, unscaled.glb, STACKED, 'visemes_ignore_influence'), ['mouth_A'], 'visemes_ignore_influence');
  }, TIMEOUT);

  it(`${AC[3]} with except: [mouth] on the idle, each mapped mouth target reads its viseme part alone within 1e-6 at the same 50 times; a planted mask that ignores mouth fails, naming mouth_A`, () => {
    requireMetal();
    const clean = stacked({ except: ['mouth'] }, undefined);
    none(stackFailures(clean.reading, clean.glb, MOUTH_LEFT_TO_VISEMES, `${ITEM} with the mouth left to the visemes`), 'the idle with except: [mouth]');
    const unmasked = stacked({ except: ['mouth'] }, undefined, 'except_mouth_ignored');
    failsNaming(stackFailures(unmasked.reading, unmasked.glb, MOUTH_LEFT_TO_VISEMES, 'except_mouth_ignored'), ['mouth_A'], 'except_mouth_ignored');
  }, TIMEOUT);
});
