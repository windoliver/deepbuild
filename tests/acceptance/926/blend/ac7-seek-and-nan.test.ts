import { describe, it } from 'vitest';
import {
  AC, FLICKS, STEP_RATE, TIMEOUT, blendDoc, boneCall, drawBones, drawnScene, evalCall, issuesOf, localOf, maxGap, missingFrames, none, paceProgram,
  presentedFailures, putEvidence, refusedBefore, requireMetal, runShow, seeded, showCall, showScenario, useBin, useDir, worldOf, type Frame, type JsonObject, type Point, type Reading,
} from './helpers.ts';
import { BIND_LOCAL, BONES, HIPS_Y, blendRigGlb } from './rig.ts';

const FPS = STEP_RATE;
const FRAMES = 360;
const NAN_FROM = 240;
const NAN_TO = 250;
const NAN_SHOWN = 245;
const PATH: Point[] = Array.from({ length: FRAMES + 2 }, (_, k): Point => {
  const a = (2 * Math.PI * k) / 240;
  return [k >= NAN_FROM && k <= NAN_TO ? Number.NaN : 1.8 * Math.cos(a), 1.8 * Math.sin(a)];
});
const program = (): ReturnType<typeof paceProgram> => paceProgram('circling', PATH, 1 / STEP_RATE);
const scene = { title: 'Five clips blended along a circle through and past the hull', span: '8s', fps: FPS };

const random = seeded(92_607);
const SAMPLED: number[] = [NAN_FROM - 1, NAN_FROM, NAN_SHOWN];
while (SAMPLED.length < 50) {
  const n = 1 + Math.floor(random() * (FRAMES - 1));
  if (!SAMPLED.includes(n)) SAMPLED.push(n);
}
for (let i = SAMPLED.length - 1; i > 0; i--) {
  const j = Math.floor(random() * (i + 1));
  [SAMPLED[i], SAMPLED[j]] = [SAMPLED[j]!, SAMPLED[i]!];
}

let drawn: { played: Reading; seeked: Reading } | null = null;
function playedAndSeeked(gpu: string, dir: string): { played: Reading; seeked: Reading } {
  if (drawn) return drawn;
  const d = drawnScene(dir, blendRigGlb(), { ...scene, program: program() });
  const seeks = SAMPLED.slice(1).map((to, k): [number, number] => [SAMPLED[k]!, to]);
  const [played, seeked] = drawBones(gpu, dir, [boneCall(d, FRAMES, FPS), boneCall(d, SAMPLED.length, FPS, seeks, SAMPLED[0])]);
  drawn = { played: played!, seeked: seeked! };
  return drawn;
}
const frameOf = (r: Reading, n: number): Frame | undefined => (r.frames ?? []).filter((f) => f.frame === n).at(-1);

describe(`${AC[7]} blend2 seeked and played, and a parameter that is NaN`, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();

  it(`${AC[7]} seeking to 50 sampled times draws the same bone matrices as playing, within 1e-6`, () => {
    requireMetal();
    const { played, seeked } = playedAndSeeked(gpu(), dir());
    const failures = [
      ...refusedBefore(played, 'played'), ...refusedBefore(seeked, 'seeked'),
      ...missingFrames(played, Array.from({ length: FRAMES }, (_, n) => n), 'played'), ...missingFrames(seeked, SAMPLED, 'seeked'),
    ];
    for (const n of SAMPLED) {
      const [p, s] = [frameOf(played, n), frameOf(seeked, n)];
      if (!p || !s) continue;
      for (const bone of BONES) {
        const [a, b] = [worldOf(p, bone), worldOf(s, bone)];
        if (!a || !b) { failures.push(`walker#${bone} at frame ${n}: no 16-number world ${a ? 'seeked' : 'played'}`); continue; }
        const gap = maxGap(a, b);
        if (!(gap <= 1e-6)) failures.push(`walker#${bone} at frame ${n}: seeked differs from played by ${gap}`);
      }
    }
    none(failures, 'blend2 seeked against played');
  }, TIMEOUT);

  it(`${AC[7]} x as NaN at steps 240 to 250 draws the bind pose and raises column.out_of_range, naming step 240`, () => {
    requireMetal();
    const { played } = playedAndSeeked(gpu(), dir());
    const failures = refusedBefore(played, 'played');
    const f = frameOf(played, NAN_SHOWN);
    const hips = f ? worldOf(f, 'hips') : null;
    if (!f || !hips) failures.push(`frame ${NAN_SHOWN}: no 16-number world for walker#hips`);
    else {
      const turned = maxGap([hips[0]!, hips[1]!, hips[2]!, hips[4]!, hips[5]!, hips[6]!, hips[8]!, hips[9]!, hips[10]!], [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      if (!(turned <= 1e-6 && Math.abs(hips[13]! - HIPS_Y) <= 1e-6)) failures.push(`walker#hips at frame ${NAN_SHOWN} is not at its bind height ${HIPS_Y} m, upright: ${JSON.stringify(hips)}`);
      for (const bone of BONES.filter((b) => b !== 'hips')) {
        const m = worldOf(f, bone);
        if (!m) { failures.push(`walker#${bone} at frame ${NAN_SHOWN}: no 16-number world`); continue; }
        const local = localOf(hips, m);
        const gap = maxGap(local, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...BIND_LOCAL[bone], 1]);
        if (!(gap <= 1e-6)) failures.push(`walker#${bone} at frame ${NAN_SHOWN} is ${gap} from its bind pose in the hips' frame: ${JSON.stringify(local)}`);
      }
    }
    const evidence = dir();
    const p = program();
    putEvidence(evidence, p.bytes);
    const doc = blendDoc({ ...scene, rig: putEvidence(evidence, blendRigGlb()), program: p }, 'agent');
    const at = (step: number): number => (step * FLICKS) / STEP_RATE;
    const [shown, ...evals] = runShow(show(), showScenario(evidence, [showCall(doc), evalCall(at(NAN_FROM)), evalCall(at(NAN_FROM + 1))]));
    failures.push(...presentedFailures(shown!, 'the blend along the circle'));
    const raised = evals.flatMap((e) => issuesOf(e!)).filter((i) => i['code'] === 'column.out_of_range');
    const named = (i: JsonObject): boolean => { const { what: _w, fix: _f, ...rest } = i; return JSON.stringify(rest).includes(`"step":${NAN_FROM}`); };
    if (!raised.some(named)) failures.push(`eval at steps ${NAN_FROM} and ${NAN_FROM + 1} raises no column.out_of_range naming step ${NAN_FROM}: ${JSON.stringify(evals).slice(0, 2000)}`);
    none(failures, 'blend2 with x as NaN');
  }, TIMEOUT);
});
