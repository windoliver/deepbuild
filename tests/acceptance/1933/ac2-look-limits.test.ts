import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../1938/helpers.ts';
import {
  AC, DEG, FIGURE, KEYS, RATE, animationNamed, characterDoc, exportDoc, exportedBytes, headYawDeg, jointsClip, keyFailures, keyTimes, nodeNamed, oneMatches,
  poseOf, readGlb, roundtripIssues, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const HEAD = `${FIGURE}#head`;

const exportHead = (planted?: Planted) => {
  const store = folder();
  return exportDoc(show(), store, characterDoc(store, true), { clips: { act: jointsClip('hold', false) } }, planted);
};

describe(`${AC[2]} a head's look_at within yaw limits of ±30° bakes into joint keys`, () => {
  it(`${AC[2]} the re-imported head yaws clamp(atan2(x, 2), −30°, 30°) within 0.01° at every key: −30° at key 0, −26.565° at key 60, 0° at key 120, +30° at key 240`, () => {
    expect([0, 60, 120, 240].map((k) => +headYawDeg(k / RATE).toFixed(3)), 'the closed form at keys 0, 60, 120 and 240').toEqual([-30, -26.565, 0, 30]);
    const g = readGlb(exportedBytes(exportHead(), 'the watching head'));
    const pose = poseOf(g, animationNamed(g, 'act'));
    const head = nodeNamed(g, HEAD);
    const failures = keyFailures(g, 'act', keyTimes(KEYS), [HEAD]);
    for (let k = 0; k < KEYS; k++) {
      const m = pose.world(head, k);
      const yaw = Math.atan2(m[8]!, m[10]!) * DEG;
      const want = headYawDeg(k / RATE);
      if (!(Math.abs(yaw - want) <= 0.01)) failures.push(`key ${k}: ${HEAD} yaws ${yaw.toFixed(4)}°, not ${want.toFixed(4)}°`);
    }
    none(failures, 'the baked look_at with limits');
  }, TIMEOUT);

  it(`${AC[2]} a planted exporter that drops the limits fails asset.roundtrip, naming the head, key 0 and its 15° error`, () => {
    const issues = roundtripIssues(exportHead('drops_look_limits'), 'the head under drops_look_limits', 'roundtrip.pose');
    oneMatches(issues, 'drops_look_limits', (i) => i['node'] === HEAD && i['key'] === 0 && Math.abs(Number(i['degrees']) - 15) <= 0.01, `naming ${HEAD} at key 0 with degrees 15`);
  }, TIMEOUT);
});
