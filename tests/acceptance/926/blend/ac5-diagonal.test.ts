import { describe, expect, it } from 'vitest';
import {
  AC, STEP_RATE, TIMEOUT, blendDoc, boneCall, contactIssues, contactsRows, drawBones, drawnScene, failsNaming, missingFrames, none, paceProgram, putEvidence,
  refusedBefore, requireMetal, shown, tilde, useBin, useDir, worldOf, type Frame, type Point,
} from './helpers.ts';
import { CLIP, FEET, PLANT_HEIGHT, blendRigGlb, cycleTravel, footAtCycles, type Foot } from './rig.ts';
import type { V3 } from '../../526/evaluation/rig.ts';

const FPS = 60;
const FRAMES = 480;
const AT: Point = [1, 1];
const program = (): ReturnType<typeof paceProgram> => paceProgram('diagonal', Array.from({ length: FRAMES + 2 }, () => AT), 1 / STEP_RATE);
const scene = { title: 'Five clips blended at (1, 1)', span: '10s', fps: FPS };
const DEG = 180 / Math.PI;
const offDiagonal = (dx: number, dz: number): number => Math.abs(Math.atan2(dx, dz) * DEG - 45);

function contactFailures(foot: Foot, track: readonly (V3 | null)[]): string[] {
  const out: string[] = [];
  let first = -1;
  let worst = { n: -1, d: 0 };
  const close = (end: number): void => {
    if (first >= 0 && worst.d > 0.01) out.push(`walker#${foot} over the contact from frame ${first} to frame ${end} moves ${worst.d.toFixed(4)} m from where it planted, by frame ${worst.n}`);
    first = -1;
    worst = { n: -1, d: 0 };
  };
  track.forEach((p, n) => {
    if (!p) { close(n - 1); out.push(`walker#${foot} at frame ${n}: no 16-number world`); return; }
    if (!(p[1] < PLANT_HEIGHT)) { close(n - 1); return; }
    if (first < 0) first = n;
    const at = track[first]!;
    const d = Math.hypot(p[0] - at[0], p[2] - at[2]);
    if (d > worst.d) worst = { n, d };
  });
  close(track.length - 1);
  return out;
}

const drawnFoot = (frames: readonly Frame[], foot: Foot): (V3 | null)[] =>
  frames.map((f) => { const m = worldOf(f, foot); return m ? [m[12]!, m[13]!, m[14]!] : null; });
const blendedFoot = (foot: Foot, cycles: (clip: 'forward' | 'left') => number): (V3 | null)[] =>
  Array.from({ length: FRAMES }, (_, n): V3 => {
    const [f, l] = [footAtCycles('forward', foot, cycles('forward') * n / FPS), footAtCycles('left', foot, cycles('left') * n / FPS)];
    return [0.5 * (f[0] + l[0]), 0.5 * (f[1] + l[1]), 0.5 * (f[2] + l[2])];
  });

describe(`${AC[5]} blend2 at (1, 1) travels the diagonal with its feet planted`, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();

  it(`${AC[5]} at (1, 1) the item's root travels along the diagonal within 1° and each planted foot stays within 1 cm over each contact`, () => {
    requireMetal();
    const [fx, fz] = cycleTravel('forward');
    const [lx, lz] = cycleTravel('left');
    expect(offDiagonal(0.5 * (fx + lx), 0.5 * (fz + lz)), 'the fixture: forward and left in one phase travel within 1° of the diagonal').toBeLessThan(1);
    expect(FEET.flatMap((foot) => contactFailures(foot, blendedFoot(foot, () => 1))), 'the fixture: in one phase no planted foot moves').toEqual([]);
    const d = drawnScene(dir(), blendRigGlb(), { ...scene, program: program() });
    const [r] = drawBones(gpu(), dir(), [boneCall(d, FRAMES, FPS)]);
    const failures = [...refusedBefore(r!, 'the blend at (1, 1)'), ...missingFrames(r!, Array.from({ length: FRAMES }, (_, n) => n), 'the blend at (1, 1)')];
    const frames = r!.frames ?? [];
    const hips = frames.map((f) => worldOf(f, 'hips'));
    const origin = hips[0];
    hips.forEach((m, n) => {
      if (!m || !origin) { failures.push(`walker#hips at frame ${n}: no 16-number world`); return; }
      const [dx, dz] = [m[12]! - origin[12]!, m[14]! - origin[14]!];
      if (Math.hypot(dx, dz) >= 0.5 && !(offDiagonal(dx, dz) <= 1)) failures.push(`walker#hips at frame ${n} has travelled (${dx.toFixed(4)}, ${dz.toFixed(4)}) m, ${offDiagonal(dx, dz).toFixed(3)}° off the diagonal`);
    });
    if (hips.length && hips.every((m) => m && origin && Math.hypot(m[12]! - origin[12]!, m[14]! - origin[14]!) < 0.5)) failures.push('walker#hips never travels 0.5 m');
    for (const foot of FEET) failures.push(...contactFailures(foot, drawnFoot(frames, foot)));
    none(failures, 'blend2 at (1, 1)');
  }, TIMEOUT);

  it(`${AC[5]} animation.contacts at its defaults passes blend2 at (1, 1)`, () => {
    const glb = blendRigGlb();
    const p = program();
    const evidence = dir();
    putEvidence(evidence, p.bytes);
    const [row] = contactsRows(show(), evidence, [blendDoc({ ...scene, rig: putEvidence(evidence, glb), program: p }, 'stored')]);
    const raised = contactIssues(row!);
    none(row!.result === 'PASS' && !raised.length ? [] : [`${row!.result}, raising ${tilde(JSON.stringify(raised)).slice(0, 600)}; blocked ${tilde(shown(row!.blocked)).slice(0, 400)}`], 'animation.contacts on blend2 at (1, 1)');
  }, TIMEOUT);

  it(`${AC[5]} planted blend2_own_phases, whose clips keep their own phases, fails, naming the frame`, () => {
    requireMetal();
    expect(FEET.flatMap((foot) => contactFailures(foot, blendedFoot(foot, (c) => 1 / CLIP[c].span))).length, 'the fixture: forward and left on their own phases move a planted foot').toBeGreaterThan(0);
    const d = drawnScene(dir(), blendRigGlb(), { ...scene, program: program() });
    const [r] = drawBones(gpu(), dir(), [boneCall(d, FRAMES, FPS)], 'blend2_own_phases');
    none(refusedBefore(r!, 'the blend at (1, 1) under blend2_own_phases'), 'blend2_own_phases draws the blend');
    failsNaming(FEET.flatMap((foot) => contactFailures(foot, drawnFoot(r!.frames ?? [], foot))), ['by frame '], 'blend2 at (1, 1) under blend2_own_phases');
  }, TIMEOUT);
});
