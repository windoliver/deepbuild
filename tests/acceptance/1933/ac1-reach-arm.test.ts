import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../1938/helpers.ts';
import {
  AC, FIGURE, KEYS, RATE, angleDeg, animationNamed, between, characterDoc, elbowBendDeg, exportDoc, exportedBytes, jointsClip, keyFailures, keyTimes,
  nodeNamed, oneMatches, placeOf, poseOf, reachAt, readGlb, roundtripIssues, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const CHAIN = ['shoulder', 'elbow', 'wrist'].map((b) => `${FIGURE}#${b}`);

const exportArm = (planted?: Planted) => {
  const store = folder();
  return exportDoc(show(), store, characterDoc(store, true), { clips: { act: jointsClip('hold', false) } }, planted);
};

describe(`${AC[1]} a two-bone arm reaching a moving target bakes into 241 joint keys`, () => {
  it(`${AC[1]} the arm's clip at sample 120 writes 241 keys per animated joint, the re-imported elbow bends 180° − acos((a² + b² − d²) ÷ 2ab) within 0.01° at every key and the wrist lies within 0.1 mm of the target`, () => {
    expect(elbowBendDeg(0), 'the closed form at key 0').toBeCloseTo(101.537, 3);
    expect(elbowBendDeg(1), 'the closed form at key 120').toBeCloseTo(79.193, 3);
    expect(elbowBendDeg(2), 'the closed form at key 240').toBeCloseTo(49.458, 3);
    const g = readGlb(exportedBytes(exportArm(), 'the reaching arm'));
    const pose = poseOf(g, animationNamed(g, 'act'));
    const [shoulder, elbow, wrist] = CHAIN.map((name) => nodeNamed(g, name)) as [number, number, number];
    const failures = keyFailures(g, 'act', keyTimes(KEYS), CHAIN.slice(0, 2));
    for (let k = 0; k < KEYS; k++) {
      const t = k / RATE;
      const [s, e, w] = [shoulder, elbow, wrist].map((n) => placeOf(pose.world(n, k)));
      const bend = angleDeg(between(s!, e!), between(e!, w!));
      if (!(Math.abs(bend - elbowBendDeg(t)) <= 0.01)) failures.push(`key ${k}: the elbow bends ${bend.toFixed(4)}°, not ${elbowBendDeg(t).toFixed(4)}°`);
      const off = Math.hypot(w![0] - reachAt(t), w![1], w![2]);
      if (!(off <= 1e-4)) failures.push(`key ${k}: the wrist is at (${w!.join(', ')}) m, ${off} m from the target (${reachAt(t)}, 0, 0) m`);
    }
    none(failures, 'the baked reach');
  }, TIMEOUT);

  it(`${AC[1]} a planted exporter that samples the clip without its constraints fails asset.roundtrip, naming the joint and key 0`, () => {
    const issues = roundtripIssues(exportArm('bakes_without_constraints'), 'the arm under bakes_without_constraints', 'roundtrip.pose');
    oneMatches(issues, 'bakes_without_constraints', (i) => CHAIN.includes(String(i['node'])) && i['key'] === 0 && i['clip'] === 'act', `naming a joint of ${CHAIN.join(', ')} at key 0 of act`);
  }, TIMEOUT);
});
