import { describe, it } from 'vitest';
import {
  AC, LEVEL, NEXT, PINNED, ROLLED, SLOW, cameraParams, cameraProblems, failsNaming, fmt, fmtPx, landmarkProblems, none,
  packProblems, project, readingOf, record, refusalProblems, showFrames, useDir, useShow, writes,
  type Fit, type Frame, type Pack, type Planted, type V2, type V3,
} from './helpers.ts';

const bin = useShow();
const scratch = useDir();

const EYE: V3 = [0.4, -12, 1];
const CORNERS: Record<string, V3> = { c_bl: [-1.2, 0, 0.2], c_br: [0.9, 0, 0.2], c_tl: [-1.2, 0, 3], c_tr: [0.9, 0, 3] };
const UPRIGHTS: [string, string][] = [['c_bl', 'c_tl'], ['c_br', 'c_tr']];
const LANDSCAPE: V2 = [1920, 1080];
const PORTRAIT: V2 = [1080, 1920];
const LANDSCAPE_SHIFT: V2 = [0.06, 0.1];
const PORTRAIT_SHIFT: V2 = [-0.05, 0.08];

interface RectCase { id: string; size: V2; fit: Fit; shift: V2 }
const CASES: RectCase[] = [
  { id: 'landscape_auto', size: LANDSCAPE, fit: 'AUTO', shift: LANDSCAPE_SHIFT },
  { id: 'landscape_horizontal', size: LANDSCAPE, fit: 'HORIZONTAL', shift: LANDSCAPE_SHIFT },
  { id: 'landscape_vertical', size: LANDSCAPE, fit: 'VERTICAL', shift: LANDSCAPE_SHIFT },
  { id: 'portrait_auto', size: PORTRAIT, fit: 'AUTO', shift: PORTRAIT_SHIFT },
  { id: 'portrait_horizontal', size: PORTRAIT, fit: 'HORIZONTAL', shift: PORTRAIT_SHIFT },
  { id: 'portrait_vertical', size: PORTRAIT, fit: 'VERTICAL', shift: PORTRAIT_SHIFT },
];

const rectFrame = (c: RectCase): Frame => ({
  id: c.id, size: c.size, shift: c.shift, landmarks: CORNERS,
  words: { lens: 35, sensor_width: 36, sensor_height: 24, sensor_fit: c.fit, location: EYE, rotation_euler: LEVEL },
});

function rectangleRun(planted?: Planted): string[] {
  none(packProblems([NEXT]), 'the next version of the lens recipe is installed from its folder');
  const frames = CASES.map(rectFrame);
  const reference = project(frames.map((f) => ({ id: f.id, size: f.size, words: f.words, shift: f.shift as V2, points: Object.values(CORNERS) })), scratch());
  const shown = showFrames(bin(), scratch(), frames.map((f) => [f, NEXT] as const), planted);
  const failures: string[] = [];
  shown.forEach((s, i) => {
    const c = CASES[i]!;
    const { reading, problem } = readingOf(s);
    if (problem) { failures.push(problem); return; }
    const px = reference.frames.get(c.id);
    if (!px) { failures.push(`${c.id}: the reference projected nothing`); return; }
    const want = new Map(Object.keys(CORNERS).map((id, k) => [id, px[k]!]));
    record(`${planted ?? 'shipped'} ${c.id}`, {
      recipe: reading!.pack, frame: c.size, camera: cameraParams(s.frame), corners: Object.fromEntries(reading!.at),
      reference: Object.fromEntries(want), reference_version: reference.version,
    });
    failures.push(...landmarkProblems(`${c.id}: ${writes(c.shift)}, ${c.fit} fit, against the reference ${reference.version}`, reading!.at, want, 0.5));
    for (const [bottom, top] of UPRIGHTS) {
      const [b, t] = [reading!.at.get(bottom)!, reading!.at.get(top)!];
      if (Math.abs(b[0] - t[0]) > 0.5) failures.push(`${c.id}: the upright ${bottom}–${top} leans: its ends land at ${fmtPx(b)} and ${fmtPx(t)}, ${fmt(Math.abs(b[0] - t[0]))} px apart in x`);
    }
  });
  return failures;
}

const ROLL_WORDS = { lens: 35, sensor_width: 36, sensor_height: 24, sensor_fit: 'AUTO' as Fit, location: EYE, rotation_euler: ROLLED };
const rolled = (id: string, shift: Frame['shift']): Frame => ({ id, size: LANDSCAPE, words: ROLL_WORDS, shift, landmarks: CORNERS });

function rollRun(planted?: Planted): string[] {
  none(packProblems([PINNED, NEXT]), 'the previous and the next version of the lens recipe are installed from their folders');
  const frames: [Frame, Pack][] = [
    [rolled('rolled_shifted', LANDSCAPE_SHIFT), NEXT],
    [rolled('rolled_pinned', 'unwritten'), PINNED],
    [rolled('rolled_unwritten', 'unwritten'), NEXT],
    [rolled('rolled_zeros', [0, 0]), NEXT],
  ];
  const [shifted, pinned, ...zero] = showFrames(bin(), scratch(), frames, planted);
  const failures = refusalProblems(shifted!.reply, 'rotation_euler');
  record(`${planted ?? 'shipped'} rolled_shifted`, { frame: LANDSCAPE, camera: cameraParams(shifted!.frame), outcome: shifted!.reply['outcome'] ?? null, issues: shifted!.reply['issues'] ?? null, notices: shifted!.reply['notices'] ?? null });
  const before = readingOf(pinned!);
  if (before.problem) return [...failures, before.problem];
  for (const s of zero) {
    const after = readingOf(s);
    if (after.problem) { failures.push(after.problem); continue; }
    const name = `${s.frame.id}: the 10° roll through ${after.reading!.pack}, ${writes(s.frame.shift)}`;
    record(`${planted ?? 'shipped'} ${s.frame.id}`, { recipe: after.reading!.pack, camera: after.reading!.camera, reference_camera: before.reading!.camera, frame_hash: after.reading!.hash, reference_frame_hash: before.reading!.hash });
    failures.push(...cameraProblems(name, after.reading!.camera, before.reading!.camera, 1e-9));
    failures.push(...landmarkProblems(name, after.reading!.at, before.reading!.at, 1e-6));
    if (after.reading!.hash !== before.reading!.hash) failures.push(`${name}: the frame hashes ${after.reading!.hash}, not ${before.reading!.hash} as the previous version's`);
  }
  return failures;
}

describe(`${AC[4]}: a level camera's shift keeps a facing rectangle where the independent reference puts it, uprights parallel, and a rolled camera with a shift is refused`, () => {
  it('the four corners of a facing rectangle, both shifts nonzero, land within 0.5 px of the reference in both orientations and every fit, and each upright keeps one x', () => {
    none(rectangleRun(), 'the shifted rectangle against the reference');
  }, SLOW);

  it('a 10° roll with a nonzero shift is refused at the pose input, and the same roll with no shift keeps the previous version\'s camera, landmarks and frame', () => {
    none(rollRun(), 'the rolled camera');
  }, SLOW);

  it('a conversion that scales the vertical shift by the image height misses the reference and fails', () => {
    failsNaming(rectangleRun('optics_shift_y_by_height'), ['landscape_auto', 'landscape_horizontal', 'portrait_horizontal'], 'optics_shift_y_by_height');
  }, SLOW);

  it('a conversion that reverses the shift sign misses the reference in every case and fails', () => {
    failsNaming(rectangleRun('optics_shift_sign_reversed'), CASES.map((c) => c.id), 'optics_shift_sign_reversed');
  }, SLOW);

  it('a next version that draws a rolled camera with a nonzero shift fails the refusal, naming the pose input', () => {
    failsNaming(rollRun('optics_rolled_shift_drawn'), ['rotation_euler'], 'optics_rolled_shift_drawn');
  }, SLOW);
});
