import { describe, expect, it } from 'vitest';
import { BAD_MESH, MOUTH_TARGETS, SHAPES, faceGlb, mouthOf, type Occurrence, type Shape } from './face.ts';
import {
  AC, ITEM, TIMEOUT, WEIGHTS, failsNaming, faceDoc, frameFlicks, ms, none, probeEntry, readAll, refusedFailures, requireMetal, useBin, useDir, view3d,
  weightGap, weightsAt, writeAsset, writeDoc, type JsonObject, type Reading,
} from './helpers.ts';

const FPS = 100;
const FRAMES = 200;
const FADE_FRAMES = 6;
const SPOKEN: Shape[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X', 'C', 'A', 'X'];
const AT = SPOKEN.map((_, k) => 10 + 15 * k);
const OCCURRENCES: Occurrence[] = SPOKEN.map((shape, k) => ({ t: frameFlicks(AT[k]!, FPS), shape }));

function visemeFailures(r: Reading, what: string): string[] {
  const failures = refusedFailures(r, what);
  if (r.refused) return failures;
  const frames = new Map(r.frames.map((f) => [f.frame, f]));
  OCCURRENCES.forEach((o, k) => {
    for (const n of [AT[k]! + FADE_FRAMES, (AT[k + 1] ?? FRAMES) - 1]) {
      const f = frames.get(n);
      const w = f ? weightsAt(f) : null;
      if (!w) { failures.push(`${what}: frame ${n} at ${ms(frameFlicks(n, FPS))} reads no ${WEIGHTS}`); continue; }
      for (const target of MOUTH_TARGETS) {
        if (o.shape === 'X' && target === mouthOf('X')) continue;
        const want = target === mouthOf(o.shape) ? 1 : 0;
        if (!weightGap(w[target], want, 1e-6)) failures.push(`${what}: ${target} reads ${JSON.stringify(w[target])} at ${ms(frameFlicks(n, FPS))}, ${ms(frameFlicks(n, FPS) - o.t)} after the ${o.shape} at ${ms(o.t)}, not ${want}`);
      }
    }
  });
  return failures;
}

function unequalFailures(entry: JsonObject, what: string): string[] {
  if (entry['code'] === undefined) return [`${what}: the mesh ${BAD_MESH}, whose primitives with targets have 2 and 1, was admitted`];
  const failures: string[] = [];
  if (entry['code'] !== 'MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT') failures.push(`${what}: the mesh ${BAD_MESH} was refused ${String(entry['code'])}, not MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT`);
  const sentence = typeof entry['what'] === 'string' ? entry['what'] : '';
  if (!sentence.includes(BAD_MESH) && !/(?:^|[^A-Za-z0-9_])mesh(?:es)?[ /]1(?![0-9A-Za-z_])/.test(sentence)) failures.push(`${what}: the refusal names neither ${BAD_MESH} nor mesh 1: ${JSON.stringify(entry['what'])}`);
  return failures;
}

describe(`${AC[2]} a face whose mouth targets map visemes A to H and X, keyed by a viseme occurrence list`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const spoken = (planted?: string): Reading => {
    const file = writeAsset(dir(), faceGlb());
    const doc = writeDoc(dir(), 'face-speaks', faceDoc({ title: 'A face speaking every viseme', sha: file.sha, span: '2s', fps: FPS, occurrences: OCCURRENCES }));
    return readAll(gpu(), dir(), [view3d({ doc, files: [file], evaluate: [WEIGHTS], frames: FRAMES, fps: FPS })], planted)[0]!;
  };

  it(`${AC[2]} 60 ms after each occurrence and until the next, the occurrence's mouth target reads 1 and every other mouth target 0 within 1e-6; a planted bake that holds the other mouth targets fails, naming mouth_A`, () => {
    requireMetal();
    expect(SHAPES.every((s) => SPOKEN.includes(s)), 'the fixture: the occurrence list holds every viseme A to H and X').toBe(true);
    none(visemeFailures(spoken(), `${ITEM} speaking`), 'the face speaking every viseme');
    failsNaming(visemeFailures(spoken('viseme_others_held'), 'viseme_others_held'), ['mouth_A'], 'viseme_others_held');
  }, TIMEOUT);

  it(`${AC[2]} a mesh lower_face whose primitives with targets have 2 and 1, beside one with none, is refused by the probe with MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT, naming the mesh; a planted import that admits it fails, naming lower_face`, () => {
    none(unequalFailures(probeEntry(gpu(), dir(), faceGlb(true)), 'the probe'), 'the face with lower_face');
    failsNaming(unequalFailures(probeEntry(gpu(), dir(), faceGlb(true), 'unequal_targets_admitted'), 'unequal_targets_admitted'), [BAD_MESH], 'unequal_targets_admitted');
  }, TIMEOUT);
});
