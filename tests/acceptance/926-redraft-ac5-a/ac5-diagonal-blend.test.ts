import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isObject, none, requireMetal, shown, tilde, useBin, useDir, writeAsset, writeJson, type JsonObject } from '../526/gpu/helpers.ts';
import { framesOf, matrixOf, plainLook, runGpu } from '../526-redraft-b/helpers.ts';
import { DIAGONAL, FEET, FPS, FRAMES, HEIGHT, blendedFeet, paceText, slidesOf, walkerGlb, type Foot, type FootPaths } from './fixtures.ts';
import { AC5, ITEM, TIMEOUT, TWIN, assemble, blendDoc, contactIssues, contactsRow, frameFlicks, putEvidence, worldPath } from './helpers.ts';
import type { V3 } from '../526/evaluation/rig.ts';

const DOC = '01JB0926D0000000000000000A';
const at = (n: number): string => `frame ${n} (t ${(n / FPS).toFixed(4)} s)`;

function rootFailures(hips: V3[]): string[] {
  const out: string[] = [];
  const start = hips[0]!;
  let far = 0;
  for (let n = 1; n < hips.length; n++) {
    const dx = hips[n]![0] - start[0], dz = hips[n]![2] - start[2];
    const len = Math.hypot(dx, dz);
    far = Math.max(far, len);
    if (len < 0.1) continue;
    const deg = (Math.acos(Math.min(1, (dx * DIAGONAL[0] + dz * DIAGONAL[2]) / len)) * 180) / Math.PI;
    if (!(deg <= 1)) out.push(`${ITEM}#hips at ${at(n)} has travelled (${dx.toFixed(4)}, ${dz.toFixed(4)}) m in x and z from frame 0, ${deg.toFixed(3)}° off the diagonal`);
  }
  if (!(far >= 1)) out.push(`${ITEM}#hips travels at most ${far.toFixed(4)} m from frame 0 over ${hips.length} frames, under 1 m`);
  return out;
}

function contactFailures(feet: FootPaths): string[] {
  const out: string[] = [];
  for (const foot of Object.keys(FEET) as Foot[]) {
    const p = feet[foot];
    let contacts = 0;
    for (let n = 0; n < p.length; n++) {
      if (!(p[n]![1] < HEIGHT) || (n > 0 && p[n - 1]![1] < HEIGHT)) continue;
      contacts++;
      let end = n;
      while (end + 1 < p.length && p[end + 1]![1] < HEIGHT) end++;
      let worst = { k: n, d: 0 };
      for (let k = n; k <= end; k++) {
        const d = Math.hypot(p[k]![0] - p[n]![0], p[k]![1] - p[n]![1], p[k]![2] - p[n]![2]);
        if (d > worst.d) worst = { k, d };
      }
      if (!(worst.d <= 0.01)) out.push(`${ITEM}#${foot}'s contact from ${at(n)} to frame ${end}: at ${at(worst.k)} it stands ${worst.d.toFixed(4)} m from where the contact began`);
    }
    if (contacts < 3) out.push(`${ITEM}#${foot} comes below 3 cm on ${contacts} contacts over ${p.length} frames, not once a stride over three strides`);
  }
  return out;
}

function pathsOf(frames: Map<number, JsonObject>): { hips: V3[]; feet: FootPaths } | string[] {
  const missing: string[] = [];
  const track = (bone: string): V3[] => Array.from({ length: FRAMES }, (_, n) => {
    const values = frames.get(n)?.['values'];
    const m = isObject(values) ? matrixOf(values[worldPath(bone)]) : null;
    if (!m) missing.push(`${ITEM}#${bone} at ${at(n)} reads ${tilde(JSON.stringify(isObject(values) ? values[worldPath(bone)] : values) ?? 'nothing').slice(0, 200)}, not a world matrix`);
    return m ? [m[12]!, m[13]!, m[14]!] : [NaN, NaN, NaN];
  });
  const hips = track('hips');
  const feet = { foot_l: track('foot_l'), foot_r: track('foot_r') };
  return missing.length ? missing.slice(0, 12) : { hips, feet };
}

describe(`${AC5} a five-clip blend2 held at (1, 1), its clips reading one phase`, () => {
  const gpu = useBin('deep-gpu');
  const show = useBin('deep-show');
  const dir = useDir();

  it(`${AC5} at (1, 1) the item's root travels along the diagonal between the forward and left clips within 1° and each foot stays within 1 cm over each contact below 3 cm`, () => {
    requireMetal();
    const glb = walkerGlb();
    expect(contactFailures(blendedFeet(glb, 'one_phase')), 'the fixture: in the one-phase blend each foot holds within 1 cm over each of its contacts').toEqual([]);
    const out = dir();
    const rig = writeAsset(out, glb);
    const program = assemble('pace', paceText());
    const pace = writeAsset(out, program.bytes);
    const doc = writeJson(out, 'blend', { id: DOC, ...blendDoc(rig.sha, program.sha) });
    const [reply] = runGpu(gpu(), out, [{
      call: 'view3d', doc, look: plainLook(), size: [320, 240], from: 0, frames: FRAMES, fps: FPS,
      assets: { [rig.sha]: rig.path, [program.sha]: pace.path }, evaluate: ['hips', 'foot_l', 'foot_r'].map(worldPath),
    }]);
    const read = pathsOf(framesOf(reply!, 'the blend at (1, 1)'));
    none(Array.isArray(read) ? read : [...rootFailures(read.hips), ...contactFailures(read.feet)], 'the blend at (1, 1): its root against the diagonal and its feet over each contact');
  }, TIMEOUT);

  it(`${AC5} animation.contacts at its defaults passes the blend at (1, 1): no foot below 3 cm moves faster than 5 cm/s`, () => {
    const glb = walkerGlb();
    expect(slidesOf(blendedFeet(glb, 'one_phase')), 'the fixture: the one-phase blend never moves a foot below 3 cm faster than 5 cm/s').toEqual([]);
    const evidence = join(dir(), 'evidence');
    mkdirSync(evidence);
    const program = assemble('pace', paceText());
    const row = contactsRow(show(), evidence, blendDoc(putEvidence(evidence, glb), putEvidence(evidence, program.bytes)));
    const raised = contactIssues(row);
    none(row.result === 'PASS' && !raised.length ? [] : [`${row.result}, raising ${tilde(JSON.stringify(raised)).slice(0, 800)}; blocked ${tilde(shown(row.blocked)).slice(0, 400)}`], 'animation.contacts on the blend at (1, 1)');
  }, TIMEOUT);

  it(`${AC5} the planted ${TWIN}, whose clips keep their own phases, fails animation.contacts naming foot_l and frame 38, where its first slide begins`, () => {
    const glb = walkerGlb();
    const own = blendedFeet(glb, 'own_phases');
    const first = (diff: 'back' | 'forward'): [Foot, number] | null => { const s = slidesOf(own, diff)[0]; return s ? [s.foot, s.frame] : null; };
    expect(first('back'), 'the fixture: with the forward clip on 1 s cycles and the left on 0.8 s cycles, each on its own time, foot_l first slides from frame 38').toEqual(['foot_l', 38]);
    expect(first('forward'), 'the fixture: the first slide starts on the same frame whichever way speed is read').toEqual(['foot_l', 38]);
    const evidence = join(dir(), 'evidence');
    mkdirSync(evidence);
    const program = assemble('pace', paceText());
    const row = contactsRow(show(), evidence, blendDoc(putEvidence(evidence, glb), putEvidence(evidence, program.bytes)), TWIN);
    const named = contactIssues(row).map((i) => (isObject(i['actual']) ? i['actual'] : {}));
    const failures: string[] = [];
    if (row.result !== 'FAIL') failures.push(`${row.result}, not FAIL; blocked ${tilde(shown(row.blocked)).slice(0, 400)}`);
    if (!named.some((a) => a['bone'] === 'foot_l' && Number(a['t']) === frameFlicks(38))) failures.push(`no animation.contacts issue names foot_l at t ${frameFlicks(38)} (frame 38); raised: ${tilde(JSON.stringify(named)).slice(0, 800)}`);
    none(failures, `animation.contacts on the planted ${TWIN}`);
  }, TIMEOUT);
});
