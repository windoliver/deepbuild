import { describe, expect, it } from 'vitest';
import {
  FLICKS, ITEM, TIMEOUT, contactIssues, missingFrames, none, putEvidence, readAll, refusedBefore, requireMetal, rowOf, runShow, scenarioOf, shown, tilde,
  useBin, useDir, verdict, view3d, worldOf, worldPath, writeAsset, writeDoc, type JsonObject, type Reading, type Row,
} from '../527/placements/helpers.ts';
import { claimId, docId, reqId } from '../1938/helpers.ts';
import {
  AC5, FEET, FPS, FRAMES, TWIN, blendDoc, judge, modelPoses, onePhase, ownPhases, slideFrames, usePilot, walkerGlb, type Pose,
} from './blend.ts';

const BONES = ['hips', ...FEET] as const;

function judged(r: Reading, what: string): string[] {
  const failures = [...refusedBefore(r, what), ...missingFrames(r, Array.from({ length: FRAMES }, (_, n) => n), what)];
  const poses: Pose[] = [];
  for (const f of [...(r.frames ?? [])].sort((a, b) => a.frame - b.frame)) {
    const at = BONES.map((b) => worldOf(f, b));
    const unread = BONES.filter((_, k) => !at[k]);
    if (unread.length) { failures.push(`${what}: frame ${f.frame} reads no 16-number world for ${unread.map((b) => `${ITEM}#${b}`).join(', ')}`); continue; }
    const [hips, footL, footR] = at.map((m) => [m![12]!, m![13]!, m![14]!] as [number, number, number]);
    poses.push({ frame: f.frame, hips: hips!, foot_l: footL!, foot_r: footR! });
  }
  return failures.length ? failures : judge(poses);
}

function contactsRow(show: string, evidence: string, doc: JsonObject, planted?: string): Row {
  const claims = { [claimId(1)]: { session: 'sess-alpha', deliverables: [docId(1)], requirements: [{ id: reqId(1), check: { kind: 'animation.contacts', item: ITEM } }] } };
  const [v] = runShow(show, scenarioOf(evidence, { [docId(1)]: doc }, claims, [verdict(claimId(1))], planted ? { planted } : {}));
  return rowOf(v!, reqId(1), `animation.contacts on the blend at (1, 1)${planted ? ` with ${planted}` : ''}`);
}

describe(`${AC5} five clips blended by blend2 at (1, 1), every clip reading one phase from logic`, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const pilot = usePilot();
  const dir = useDir();

  it(`${AC5} at (1, 1) the root travels along the diagonal within 1° and each foot stays within 1 cm of where it planted over each contact below 3 cm, read from view3d's evaluated bones over 240 frames; ${TWIN} fails, naming the frame`, () => {
    requireMetal();
    const glb = walkerGlb();
    expect(judge(modelPoses(glb, onePhase)), 'the fixture: on one phase the root heads along the diagonal and no foot below 3 cm moves 1 cm').toEqual([]);
    expect(judge(modelPoses(glb, ownPhases)).filter((f) => f.startsWith('foot_')).length, 'the fixture: on their own phases the forward and left clips drift apart and a planted foot moves').toBeGreaterThan(0);
    const rig = writeAsset(dir(), glb);
    const program = writeAsset(dir(), pilot());
    const doc = writeDoc(dir(), 'blend-at-1-1', blendDoc(rig.sha, program.sha));
    const call = view3d({ doc, files: [rig, program], evaluate: BONES.map(worldPath), frames: FRAMES, fps: FPS });
    const [blend] = readAll(gpu(), dir(), [call]);
    none(judged(blend!, 'the blend at (1, 1)'), 'the blend at (1, 1), its root and its planted feet');
    const [twin] = readAll(gpu(), dir(), [call], TWIN);
    const failures = judged(twin!, TWIN);
    const listed = `\n  ${failures.slice(0, 20).join('\n  ')}`;
    expect(failures.some((f) => /^the root at frame \d+ /.test(f)), `${TWIN}: a failure names the frame where the root leaves the diagonal:${listed}`).toBe(true);
    expect(failures.some((f) => /^foot_[lr] at frame \d+ /.test(f)), `${TWIN}: a failure names the frame where a planted foot moves past 1 cm:${listed}`).toBe(true);
  }, TIMEOUT);

  it(`${AC5} animation.contacts at its defaults passes the blend at (1, 1) and fails ${TWIN}, naming a foot and the frame it slides from`, () => {
    const glb = walkerGlb();
    expect(slideFrames(modelPoses(glb, onePhase)), 'the fixture: on one phase no foot under 3 cm moves faster than 5 cm/s').toEqual([]);
    expect(slideFrames(modelPoses(glb, ownPhases)).length, 'the fixture: on their own phases a foot under 3 cm moves faster than 5 cm/s').toBeGreaterThan(0);
    const evidence = dir();
    const doc = blendDoc(putEvidence(evidence, glb), putEvidence(evidence, pilot()));
    const clean = contactsRow(show(), evidence, doc);
    const raised = contactIssues(clean);
    none(clean.result === 'PASS' && !raised.length ? [] : [`${clean.result}, raising ${tilde(JSON.stringify(raised)).slice(0, 600)}; blocked ${tilde(shown(clean.blocked)).slice(0, 400)}`], 'animation.contacts on the blend at (1, 1)');
    const twin = contactsRow(show(), evidence, doc, TWIN);
    const step = FLICKS / FPS;
    const failures: string[] = [];
    if (twin.result !== 'FAIL') failures.push(`${TWIN}: ${twin.result}, not FAIL; blocked ${tilde(shown(twin.blocked)).slice(0, 400)}`);
    const named = contactIssues(twin).map((i) => (i['actual'] ?? {}) as JsonObject).filter((a) => {
      const frame = Number(a['t']) / step;
      return FEET.some((f) => f === a['bone']) && Number.isInteger(frame) && frame >= 0 && frame < FRAMES;
    });
    if (!named.length) failures.push(`${TWIN}: no animation.contacts issue names a foot and a frame of the 240: ${tilde(JSON.stringify(contactIssues(twin))).slice(0, 600)}`);
    none(failures, `animation.contacts on ${TWIN}`);
  }, TIMEOUT);
});
