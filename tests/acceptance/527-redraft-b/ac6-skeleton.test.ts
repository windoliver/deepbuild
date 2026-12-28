import { describe, expect, it } from 'vitest';
import { failsNaming, none, requireMetal, runShow, useBin, useDir, type JsonObject } from '../526-redraft-b/helpers.ts';
import { camera, drew, far, fmt, mode, scenario, scene, seed, show, sun, vec3 } from '../427/helpers.ts';
import { AC6, ARM, ARM_FPS, BIND_WRIST, POSED_WRIST, TIMEOUT, WRIST, armExtra, armGlb } from './fixtures.ts';
import type { V3 } from '../526/evaluation/rig.ts';

const PLANTED = 'skeleton_draws_bind_pose';
const armDoc = (sha: string): JsonObject => scene('A two-bone arm bending its elbow', {
  cam: camera([0.3, 0.1, 0], 1.6),
  key: sun(),
  [ARM]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
}, armExtra(sha));
const skeletonAt = (seconds: string): JsonObject => mode('skeleton', { t: seconds });

function wristAt(rows: JsonObject[]): V3 | null {
  const row = rows.find((r) => r['id'] === WRIST && r['what'] === 'joint');
  return row ? vec3(row['pos']) : null;
}
function wristFailures(rows: JsonObject[], what: string): string[] {
  const at = wristAt(rows);
  if (!at) return [`${what}: drawn holds no joint row for ${WRIST}: ${JSON.stringify(rows).slice(0, 800)}`];
  return far(at, POSED_WRIST, 1e-6) ? [`${what}: the joint ${WRIST} reads and is drawn at ${fmt(at)} m, not ${fmt(POSED_WRIST)} m within 1e-6`] : [];
}

describe(AC6, () => {
  const bin = useBin('deep-show');
  const dir = useDir();

  it(`${AC6} in skeleton mode at t = 1 s the two-bone arm whose clip bends the elbow 90° about +z reads its wrist joint at (0.30, 0.25, 0) m within 1e-6 and draws it there, and a planted mode that draws the bind pose reads (0.55, 0, 0) m and fails, naming the joint`, () => {
    requireMetal();
    const evidence = dir();
    const doc = armDoc(seed(evidence, armGlb()));
    const at1 = (planted?: string): JsonObject[] => {
      const replies = runShow(bin(), scenario(evidence, [show(doc), skeletonAt('1s')], planted ? { planted } : {}));
      return drew(replies[1]!, `skeleton at 1 s${planted ? ` under ${planted}` : ''}`).rows;
    };
    none(wristFailures(at1(), 'skeleton at 1 s'), 'the skeleton mode draws the evaluated pose');
    const planted = at1(PLANTED);
    expect(far(wristAt(planted), BIND_WRIST, 1e-6), `${PLANTED}: the wrist reads the bind pose's ${fmt(BIND_WRIST)} m, got ${fmt(wristAt(planted))}`).toBe(false);
    failsNaming(wristFailures(planted, PLANTED), [WRIST], PLANTED);
  }, TIMEOUT);

  it(`${AC6} a seek to 1 s in skeleton mode gives the same snapshot hash as playing to it frame by frame from 0 s`, () => {
    requireMetal();
    const evidence = dir();
    const doc = armDoc(seed(evidence, armGlb()));
    const frames = Array.from({ length: ARM_FPS + 1 }, (_, k) => skeletonAt(`${(k / ARM_FPS).toFixed(1)}s`));
    const played = runShow(bin(), scenario(evidence, [show(doc), ...frames]));
    const playedTo = drew(played.at(-1)!, 'skeleton at 1 s, played from 0 s');
    const [, sought] = runShow(bin(), scenario(evidence, [show(doc), skeletonAt('1s')]));
    const seekedTo = drew(sought!, 'skeleton at 1 s, seeked');
    none(wristFailures(playedTo.rows, 'skeleton at 1 s, played from 0 s'), 'the played frame draws the evaluated pose');
    expect(seekedTo.sha, 'the snapshot seeked to 1 s has the hash of the one played to it').toBe(playedTo.sha);
  }, TIMEOUT);
});
