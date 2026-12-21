import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../1938/helpers.ts';
import { humanoidMap } from '../527/placements/helpers.ts';
import { HEAD_LIMIT_DEG, NECK_REQUIRED, headPitchDeg, neckGlb } from '../527/placements/rigs.ts';
import { AC, RATE, SPAN_S, clipChannels, exportClips, jointsClip, keep, keyTimeFailures, pitchDeg, place, receiptOf, rotationOf, roundtripIssues, type Planted, type Rig, type Scene } from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const ITEM = 'walker';
const PEAK_KEY = RATE;

async function nodScene(store: string, glb: Buffer): Promise<Scene> {
  const rig: Rig = { item: ITEM, sha: keep(store, glb), boneMap: keep(store, await humanoidMap(glb, NECK_REQUIRED)) };
  return {
    name: 'nod-limited', rig,
    clips: { base: 'base', nod: 'nod' },
    placements: { base: place(rig, 'base'), nod: place(rig, 'nod', { blend: 'add', only: ['head'] }) },
    constraints: { head_limit: { kind: 'limit', owner: `${ITEM}#head`, rot: [[-HEAD_LIMIT_DEG, HEAD_LIMIT_DEG], [-180, 180], [-180, 180]] } },
  };
}

async function exportNod(planted?: Planted) {
  const store = folder();
  const glb = neckGlb();
  return { glb, e: exportClips(show(), store, await nodScene(store, glb), { nod: jointsClip('nod', false) }, planted) };
}

describe(`${AC[3]} #527's nod added on the head only over a 6° base, with a limit {rot} of ±10° on the head, baked into joint keys`, () => {
  it(`${AC[3]} the exported head reads 10° at the nod's peak, key 120, and the limited sum of the base and the nod at each of the 241 keys, within 0.01°`, async () => {
    const { glb, e } = await exportNod();
    receiptOf(e, 'the limited nod');
    expect(headPitchDeg(glb, PEAK_KEY / RATE, HEAD_LIMIT_DEG), 'the fixture: the limited head peaks at 10°').toBeCloseTo(HEAD_LIMIT_DEG, 6);
    expect(headPitchDeg(glb, PEAK_KEY / RATE, null), 'the fixture: unlimited, the head peaks at 14°').toBeCloseTo(14, 3);
    const head = rotationOf(clipChannels(readFileSync(e.out), 'nod'), `${ITEM}#head`, 'the nod clip');
    const failures = keyTimeFailures(head, SPAN_S * RATE + 1, 'the nod clip');
    const peak = head.output[PEAK_KEY] ? pitchDeg(head.output[PEAK_KEY]) : NaN;
    if (!(Math.abs(peak - HEAD_LIMIT_DEG) <= 0.01)) failures.push(`${ITEM}#head at key ${PEAK_KEY}, the nod's peak, is pitched ${peak.toFixed(4)}°, not 10°`);
    head.output.forEach((q, k) => {
      const want = headPitchDeg(glb, k / RATE, HEAD_LIMIT_DEG);
      const got = pitchDeg(q);
      if (!(Math.abs(got - want) <= 0.01)) failures.push(`${ITEM}#head at key ${k} is pitched ${got.toFixed(4)}°, not the limited sum ${want.toFixed(4)}°`);
    });
    none(failures, 'the head baked after the add and the limit');
  }, TIMEOUT);

  it(`${AC[3]} a planted exporter that bakes the pose before the limit fails asset.roundtrip with a roundtrip.pose issue naming ${ITEM}#head`, async () => {
    const { e } = await exportNod('bakes_before_limit');
    const pose = roundtripIssues(e, 'the nod under bakes_before_limit', 'roundtrip.pose');
    const naming = pose.filter((i) => i['node'] === `${ITEM}#head` && i['joint'] === 'head');
    expect(naming.length, `a roundtrip.pose issue naming node ${ITEM}#head and joint head: ${JSON.stringify(e.reply).slice(0, 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
