import { describe, expect, it } from 'vitest';
import { AC, LIMITS, TIMEOUT, boneMapByTool, evidenceWith, failsNaming, isObject, judgeLimits, limitsIssues, near, none, readProfile, readingOf, sha256, type Profile } from './helpers.ts';
import { BEND_AT_S, FOREARM, PAST_DEG, forearmDeg, frameTimes, humanoidGlb, keyTimes, walkPeaks } from './rig.ts';

function bentWalkFixture(): { glb: Buffer; peak: number; profile: Profile } {
  const profile = readProfile();
  const elbow = profile.limits[FOREARM]!.swing;
  const glb = humanoidGlb(elbow[1]);
  for (const [bone, peak] of walkPeaks()) {
    const range = profile.limits[bone];
    if (range) expect(range.swing[0] <= 0 && peak <= range.swing[1] && range.twist[0] <= 0 && range.twist[1] >= 0, `the fixture: the walk swings ${bone} from 0 to ${peak} degrees with no twist, inside its range ${JSON.stringify(range)}`).toBe(true);
  }
  const peak = elbow[1] + PAST_DEG;
  expect(Math.max(...frameTimes().map((t) => forearmDeg(glb, 'walk_bent', t))), `the fixture: the bent walk's ${FOREARM} peaks at ${peak} degrees`).toBeCloseTo(peak, 3);
  expect(forearmDeg(glb, 'walk_bent', BEND_AT_S), `the fixture: the bend peaks at ${BEND_AT_S} s`).toBeCloseTo(peak, 3);
  const atKeys = keyTimes(glb, 'walk_bent').map((t) => forearmDeg(glb, 'walk_bent', t));
  expect(Math.max(...atKeys), `the fixture: at every key time of the bent walk ${FOREARM} lies inside the elbow range [${elbow.join(', ')}]`).toBeLessThanOrEqual(elbow[1]);
  return { glb, peak, profile };
}

async function walks(planted?: string): Promise<string[]> {
  const { glb, peak, profile } = bentWalkFixture();
  const map = await boneMapByTool(glb);
  const from = sha256(map);
  const { rows } = judgeLimits(evidenceWith(glb, map), sha256(glb), [{ item: 'walker', clip: 'walk', from }, { item: 'bent', clip: 'walk_bent', from }], planted);
  const failures: string[] = [];
  const walker = rows.get('walker')!;
  if (walker.result !== 'PASS' || limitsIssues(walker).length) failures.push(`the walk on the mapped humanoid: ${walker.result}, raising ${JSON.stringify(limitsIssues(walker)).slice(0, 500)}, not PASS`);
  const reading = readingOf(walker, 'walker');
  const read = reading && isObject(reading['profile']) ? reading['profile'] : {};
  if (reading?.['pass'] !== true || read['name'] !== 'humanoid' || read['key'] !== profile.key) failures.push(`the walk: its reading is ${JSON.stringify(reading).slice(0, 500)}, not {item: walker, pass: true, profile: {name: humanoid, key: ${profile.key}}}`);
  const bent = rows.get('bent')!;
  const range = profile.limits[FOREARM]!.swing;
  const named = limitsIssues(bent).find((a) => a['bone'] === FOREARM && a['part'] === 'swing' && near(a['deg'], peak, 0.01) && near(a['t'], BEND_AT_S, 1e-6) && near(a['clip_s'], BEND_AT_S, 1e-6)
    && (a['clip'] === 'walk_bent' || a['animation'] === 'walk_bent') && JSON.stringify(a['range']) === JSON.stringify(range));
  if (bent.result !== 'FAIL' || !named) failures.push(`the walk with ${FOREARM} bent to ${peak} degrees at ${BEND_AT_S} s, between its keys at 0.4 and 0.6 s: ${bent.result}, raising ${JSON.stringify(limitsIssues(bent)).slice(0, 600)}, not FAIL with ${LIMITS} {clip: walk_bent, bone: ${FOREARM}, part: swing, deg: ${peak}, range: [${range.join(', ')}], t: ${BEND_AT_S}, clip_s: ${BEND_AT_S}}`);
  return failures;
}

describe(`${AC[1]} animation.limits holds a mapped humanoid's walk to the profile's ranges at every frame`, () => {
  it(`${AC[1]} the walk passes, and the walk with the left forearm bent ${PAST_DEG} degrees past the elbow range at 0.5 s fails, naming the clip, ${FOREARM}, the angle and the time`, async () => {
    none(await walks(), `${LIMITS} on the walk and the bent walk`);
  }, TIMEOUT);

  it(`${AC[1]} planted limits_keys_only samples only the clip's keys, passes the bend that peaks between two keys and fails, naming ${FOREARM}`, async () => {
    failsNaming(await walks('limits_keys_only'), [FOREARM], `the planted ${LIMITS} that samples only the clip's key times`);
  }, TIMEOUT);
});
