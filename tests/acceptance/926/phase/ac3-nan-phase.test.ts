import { describe, expect, it } from 'vitest';
import {
  AC, ITEM, TIMEOUT, bipedDoc, drawAll, evalReplies, frameAt, holdsStep, issuesIn, namedIn, none, offBy, putEvidence, requireMetal, shown, tilde,
  useBin, useDir, view3d, worldOf, writeAsset, writeJson,
} from './helpers.ts';
import { ARRAYS, pacerProgram } from './programs.ts';
import { BIND, BONES, NAN_FROM, NAN_TO, bipedGlb, frameFlicks } from './rig.ts';

const SECONDS = 6;
const SEEK_TO = 305;
const BIND_FRAMES = Array.from({ length: NAN_TO - NAN_FROM }, (_, i) => NAN_FROM + 1 + i);
const PHASE_FRAMES = [NAN_FROM - 5, NAN_TO + 5];
const nanDoc = (glb: string, program: string, stored: boolean): ReturnType<typeof bipedDoc> =>
  bipedDoc({ title: 'A walk and run whose phase holds NaN at steps 300 to 310', glb, program, seconds: SECONDS, travels: false }, stored);

describe(`${AC[3]} a phase array that holds NaN at steps 300 to 310`, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();

  it(`${AC[3]} the item draws its bind pose while the phase it reads is NaN, and a seek straight to step 305 draws what play draws, by pixel hash`, () => {
    requireMetal();
    const files = [writeAsset(dir(), bipedGlb()), writeAsset(dir(), pacerProgram(true))];
    const doc = writeJson(dir(), 'nan', nanDoc(files[0]!.sha, files[1]!.sha, true));
    const [played, seeked] = drawAll(gpu(), dir(), [
      view3d({ doc, files, frames: NAN_TO + 11, capture: [SEEK_TO] }),
      view3d({ doc, files, frames: 2, seeks: [[0, SEEK_TO]], capture: [SEEK_TO] }),
    ]);
    const failures: string[] = [];
    for (const n of BIND_FRAMES) {
      const f = frameAt(played!, n, 'played');
      for (const bone of BONES) {
        const m = worldOf(f, bone);
        const off = m ? offBy(m, BIND[bone]) : Number.NaN;
        if (!(off <= 1e-6)) failures.push(`frame ${n}, walker#${bone}: ${m ? `${off.toExponential(3)} m from its bind pose` : `reads ${JSON.stringify(f.values[`items/walker#${bone}/world`])}`}`);
      }
    }
    for (const n of PHASE_FRAMES) {
      const f = frameAt(played!, n, 'played');
      const off = Math.max(...BONES.map((bone) => { const m = worldOf(f, bone); return m ? offBy(m, BIND[bone]) : 0; }));
      if (!(off >= 1e-3)) failures.push(`frame ${n}, where the phase is finite: the item stands in its bind pose, not the blend`);
    }
    const [p, s] = [frameAt(played!, SEEK_TO, 'played'), frameAt(seeked!, SEEK_TO, 'seeked')];
    if (!p.hash || p.hash !== s.hash) failures.push(`frame ${SEEK_TO}: the seeked frame's pixel hash ${String(s.hash)} isn't the played one's ${String(p.hash)}`);
    none(failures, `the item while its phase is NaN, played and seeked to step ${SEEK_TO}`);
  }, TIMEOUT);

  it(`${AC[3]} the NaN phase raises column.out_of_range naming the item, the array ${ARRAYS.phase} and step ${NAN_FROM}`, () => {
    const evidence = dir();
    const glb = putEvidence(evidence, bipedGlb());
    const program = putEvidence(evidence, pacerProgram(true));
    const times = [NAN_FROM - 1, NAN_FROM, NAN_FROM + 0.5, NAN_FROM + 1, NAN_FROM + 1.5, SEEK_TO].map(frameFlicks);
    const [presented, ...evals] = evalReplies(show(), evidence, nanDoc(glb, program, false), times);
    const raised = [presented!, ...evals].flatMap(issuesIn).filter((i) => i['code'] === 'column.out_of_range');
    const named = raised.filter((i) => namedIn(i).includes(ITEM) && namedIn(i).includes(ARRAYS.phase) && holdsStep(i, NAN_FROM));
    expect(named.length, `column.out_of_range names ${ITEM}, ${ARRAYS.phase} and step ${NAN_FROM}; raised: ${tilde(JSON.stringify(raised)).slice(0, 1500)}; the replies: ${tilde(shown([presented!, ...evals].map((r) => ({ outcome: r['outcome'] ?? null, code: r['code'] ?? null, issues: issuesIn(r).map((i) => i['code'] ?? null) })))).slice(0, 1500)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
