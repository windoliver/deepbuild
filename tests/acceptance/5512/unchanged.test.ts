import { describe, it } from 'vitest';
import {
  AC, NEXT, PINNED, SLOW, arr, cameraParams, cameraProblems, failsNaming, fixture, landmarkProblems, none, obj, packAt,
  packProblems, readingOf, record, showFrames, useDir, useShow, writes,
  type Frame, type JsonObject, type Pack, type Planted, type Shift, type V2, type V3, type Words,
} from './helpers.ts';

const bin = useShow();
const scratch = useDir();

const FX = fixture('reference-cameras.json');
const LANDMARKS = obj(FX['landmarks'], 'landmarks') as unknown as Record<string, V3>;

interface Reference { id: string; size: V2; words: Words; expanded: JsonObject; landmarksPx: Map<string, V2> }
const REFERENCES: Reference[] = arr(FX['cameras'], 'cameras').map((v, i) => {
  const c = obj(v, `cameras[${i}]`);
  return {
    id: String(c['id']), size: c['size'] as V2, words: obj(c['words'], `cameras[${i}].words`) as unknown as Words,
    expanded: obj(c['expanded'], `cameras[${i}].expanded`),
    landmarksPx: new Map(Object.entries(obj(c['landmarks_px'], `cameras[${i}].landmarks_px`)).map(([k, p]) => [k, p as V2])),
  };
});

const frameOf = (r: Reference, shift: Shift): Frame => ({ id: r.id, size: r.size, words: r.words, shift, landmarks: LANDMARKS, block: true });
const SHIFTS: Shift[] = ['unwritten', [0, 0]];

function unchangedRun(planted?: Planted): string[] {
  none(packProblems([PINNED, NEXT]), 'the previous and the next version of the lens recipe are installed from their folders');
  const frames: [Frame, Pack][] = REFERENCES.flatMap((r) => [[frameOf(r, 'unwritten'), PINNED], ...SHIFTS.map((s): [Frame, Pack] => [frameOf(r, s), NEXT])]);
  const shown = showFrames(bin(), scratch(), frames, planted);
  const failures: string[] = [];
  REFERENCES.forEach((r, i) => {
    const [pinned, ...next] = shown.slice(i * 3, i * 3 + 3);
    const before = readingOf(pinned!);
    if (before.problem) { failures.push(before.problem); return; }
    const ref = before.reading!;
    const pinnedName = `${r.id} pinned to ${packAt(PINNED)}`;
    failures.push(...cameraProblems(pinnedName, ref.camera, r.expanded, 1e-9));
    failures.push(...landmarkProblems(pinnedName, ref.at, r.landmarksPx, 1e-6));
    next.forEach((s) => {
      const name = `${r.id} through ${packAt(NEXT)}, ${writes(s.frame.shift)}`;
      const after = readingOf(s);
      if (after.problem) { failures.push(after.problem); return; }
      const got = after.reading!;
      record(`${planted ?? 'shipped'} ${r.id} ${writes(s.frame.shift)}`, {
        recipe: got.pack, reference_recipe: ref.pack, frame: r.size, camera: cameraParams(s.frame),
        landmarks: Object.fromEntries(got.at), reference_landmarks: Object.fromEntries(ref.at), frame_hash: got.hash, reference_frame_hash: ref.hash,
      });
      failures.push(...landmarkProblems(name, got.at, ref.at, 1e-6));
      if (got.hash !== ref.hash) failures.push(`${name}: the frame hashes ${got.hash}, not the reference camera's ${ref.hash}`);
    });
  });
  return failures;
}

describe(`${AC[1]}: leaving the shift out or writing zeros keeps every reference camera, and documents pinned to the previous version keep their results`, () => {
  it('each reference camera through the next version, shift unwritten and shift (0, 0), projects its landmarks and hashes its frame as the previous version does, and the pinned document expands as recorded at the base', () => {
    none(unchangedRun(), 'the reference cameras with no shift');
  }, SLOW);

  it('a next version that writes the field of view across the fitted side instead of the wider side moves the portrait and landscape reference cameras and fails', () => {
    failsNaming(unchangedRun('optics_fov_across_fitted_side'), ['portrait_horizontal', 'landscape_vertical'], 'optics_fov_across_fitted_side');
  }, SLOW);
});
