import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ITEMS, KIT_TOLERANCE, TAG, TRAVEL_FRAME, judgeBand, readFinal, requireMetal, runView3d, travelCall, useBuilds, useOut } from './helpers.mjs';

const builds = useBuilds({ base: true });
const out = useOut();
const PLANTED = 'velocity_target_8bit';

function picture(bin, planted) {
  const dir = out();
  const frames = runView3d(bin, dir, travelCall(dir), planted);
  const frame = frames.find((x) => x.frame === TRAVEL_FRAME);
  assert.ok(frame, `frame ${TRAVEL_FRAME} is reported`);
  return readFinal(dir, frame, `${bin.endsWith('-base') ? 'the base' : 'the change'}${planted ? ` under ${planted}` : ''}`);
}

function itemsOffTheBase(base, drawn) {
  return Object.entries(ITEMS).flatMap(([id, item]) => {
    const j = judgeBand(base, drawn, item.rows);
    console.log(`${id} (travels ${item.travelPx} px): ${JSON.stringify(j)}`);
    return j.pass ? [] : [`${id}: ${j.off} px off by more than ${KIT_TOLERANCE.within} code (${j.allowed} allowed)${j.pastCeiling ? `, past the ceiling of ${KIT_TOLERANCE.ceiling} at ${JSON.stringify(j.pastCeiling)}` : ''}${j.window ? `, a ${j.window.size} px window holds ${j.window.off} off at ${j.window.x},${j.window.y}` : ''}`];
  });
}

describe(`${TAG[2]} a pixel's travel keeps its range and its step`, () => {
  it(`${TAG[2]} an item that travels the largest distance a frame allows, and one that travels a hundredth of a pixel less beside it, blur within the kit's tolerance of the base's pictures`, () => {
    requireMetal();
    const base = picture(builds.base());
    const drawn = picture(builds.change());
    assert.deepEqual(itemsOffTheBase(base, drawn), [], 'each item blurs as the base blurs it, within the kit\'s tolerance');
  });

  it(`${TAG[2]} planted ${PLANTED}: a velocity target of 8-bit channels fails, naming the item`, () => {
    requireMetal();
    const base = picture(builds.base());
    const drawn = picture(builds.change(), PLANTED);
    const problems = itemsOffTheBase(base, drawn);
    console.log(`${TAG[2]} ${PLANTED}: ${problems.join(' | ')}`);
    assert.ok(problems.some((p) => p.startsWith('farthest:') || p.startsWith('hundredth:')), `the check fails the planted target naming an item: ${problems.join(' | ')}`);
  });
});
