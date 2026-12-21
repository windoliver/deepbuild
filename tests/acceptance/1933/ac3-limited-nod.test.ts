import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, putEvidence, useBuild, useFolders } from '../1938/helpers.ts';
import { aboutX, humanoidMap, localOf } from '../527/placements/helpers.ts';
import { HEAD_BASE_DEG, HEAD_LIMIT_DEG, NECK_REQUIRED, NOD_PEAK_DEG, headPitchDeg, neckGlb } from '../527/placements/rigs.ts';
import {
  AC, KEYS, RATE, animationNamed, exportDoc, exportedBytes, jointsClip, keyFailures, keyTimes, nodeNamed, oneMatches, place, poseOf, readGlb, roundtripIssues,
  sceneDoc, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const ITEM = 'walker';
const HEAD = `${ITEM}#head`;
const PEAK_KEY = RATE;

const exportNod = async (planted?: Planted) => {
  const store = folder();
  const glb = neckGlb();
  const doc = sceneDoc({
    name: 'limited-nod', rig: { sha: putEvidence(store, glb), boneMap: putEvidence(store, await humanoidMap(glb, NECK_REQUIRED)) }, item: ITEM,
    clips: { base: 'base', nod: 'nod' },
    placements: { base: place('base', ITEM), nod: place('nod', ITEM, { blend: 'add', only: ['head'] }) },
    constraints: { head_limit: { kind: 'limit', owner: HEAD, rot: [[-HEAD_LIMIT_DEG, HEAD_LIMIT_DEG], [-180, 180], [-180, 180]] } },
  });
  return { glb, e: exportDoc(show(), store, doc, { clips: { nod: jointsClip('nod', false) } }, planted) };
};

describe(`${AC[3]} #527's nod added on the head over a 6° base, limited to ±10°, bakes after the limit`, () => {
  it(`${AC[3]} the re-imported head pitches 10° at the nod's peak within 0.01°, and the limited sum at every key`, async () => {
    const { glb, e } = await exportNod();
    expect(headPitchDeg(glb, 1, null), 'the fixture: 6° plus the nod peaks at 14°').toBeCloseTo(HEAD_BASE_DEG + NOD_PEAK_DEG, 6);
    const g = readGlb(exportedBytes(e, 'the limited nod'));
    const pose = poseOf(g, animationNamed(g, 'nod'));
    const [neck, head] = [nodeNamed(g, `${ITEM}#neck`), nodeNamed(g, HEAD)];
    const failures = keyFailures(g, 'nod', keyTimes(KEYS), [HEAD]);
    for (let k = 0; k < KEYS; k++) {
      const pitch = aboutX(localOf(pose.world(neck, k), pose.world(head, k)));
      const want = k === PEAK_KEY ? HEAD_LIMIT_DEG : headPitchDeg(glb, k / RATE, HEAD_LIMIT_DEG);
      if (!(Math.abs(pitch - want) <= 0.01)) failures.push(`key ${k}: ${HEAD} pitches ${pitch.toFixed(4)}°, not ${want.toFixed(4)}°`);
    }
    none(failures, 'the baked nod after the limit');
  }, TIMEOUT);

  it(`${AC[3]} a planted exporter that bakes the pose before the limit fails asset.roundtrip, naming the head`, async () => {
    const issues = roundtripIssues((await exportNod('bakes_before_limit')).e, 'the nod under bakes_before_limit', 'roundtrip.pose');
    oneMatches(issues, 'bakes_before_limit', (i) => i['node'] === HEAD, `naming ${HEAD}`);
  }, TIMEOUT);
});
