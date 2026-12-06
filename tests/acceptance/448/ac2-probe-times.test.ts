import { describe, it } from 'vitest';
import {
  AC, CHANNELS, HOUSE, type V3, arr, bakeAssets, bakeTimes, fmt, frameAt, framesOf, hashOf, houseDuskDoc, none, obj, project, requireMetal, rgb, runGpu,
  useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[2];
const bin = useGpu();
const dir = useDir();
const AT = [5, 10, 25, 40, 45] as const;
const MID = 25;

function duskFailures(): string[] {
  const out = dir();
  const doc = writeJson(out, 'house-dusk', houseDuskDoc());
  const bakes = bakeTimes(bin(), out, doc, 'bounce', 2);
  const common = { doc, look: HOUSE.look, size: HOUSE.size, fps: HOUSE.fps, assets: bakeAssets(bakes), bakes: { 'bake.dusk': bakes.map((b) => ({ inputs: b.inputs, grid: b.grid })) }, probes: true, probe_points: [project(HOUSE.cam, HOUSE.floorPoint)] };
  const replies = runGpu(bin(), out, [
    ...AT.map((t) => view3dCall({ ...common, from: t, frames: 1, capture: [t] })),
    view3dCall({ ...common, from: 0, frames: MID + 1, capture: [MID] }),
  ]);
  const irr = new Map<number, V3>();
  const hashes = new Map<number, string>();
  AT.forEach((t, i) => {
    const f = frameAt(framesOf(replies[i]!, `the house at ${t} s`), t, `the house at ${t} s`);
    const point = obj(arr(f.raw['probe_points'], `the house at ${t} s: probe_points`)[0], `the house at ${t} s: the floor point`);
    irr.set(t, rgb(point['irradiance'], `the house at ${t} s: the floor point's indirect irradiance`));
    hashes.set(t, hashOf(f, `the house at ${t} s`));
  });
  const failures: string[] = [];
  const [first, last] = [irr.get(10)!, irr.get(40)!];
  if (!first.some((v, c) => Math.abs(v - last[c]!) > 0.05 * Math.max(v, last[c]!))) failures.push(`the bakes at 10 s ${fmt(first)} and 40 s ${fmt(last)} differ by under 5% in every channel, so the dusk doesn't move the bounce light`);
  const mid = irr.get(MID)!;
  mid.forEach((v, c) => {
    const want = (first[c]! + last[c]!) / 2;
    if (!(Math.abs(v - want) <= 0.01 * want)) failures.push(`at 25 s the floor point's ${CHANNELS[c]} indirect irradiance is ${v.toFixed(4)} lx, not the mean of its two bakes ${want.toFixed(4)} within 1%`);
  });
  const before = irr.get(5)!; const after = irr.get(45)!;
  if (before.some((v, c) => v !== first[c])) failures.push(`before 10 s (at 5 s) the floor point reads ${fmt(before)}, not the first bake's ${fmt(first)} exactly`);
  if (after.some((v, c) => v !== last[c])) failures.push(`after 40 s (at 45 s) the floor point reads ${fmt(after)}, not the last bake's ${fmt(last)} exactly`);
  const played = hashOf(frameAt(framesOf(replies[AT.length]!, 'the house played to 25 s'), MID, 'the house played to 25 s'), 'the house played to 25 s');
  if (played !== hashes.get(MID)) failures.push(`the frame at 25 s played from 0 (${played}) differs from the one sought to 25 s (${hashes.get(MID)})`);
  return failures;
}

describe(`${ID} a probe with two times mixes its bakes by t over a dusk`, () => {
  it(`${ID} the house's floor point at 25 s takes the mean of the 10 s and 40 s bakes within 1%, holds the first before 10 s and the last after 40 s exactly, and 25 s sought equals played`, () => {
    requireMetal();
    none(duskFailures(), 'the house at dusk');
  }, 3_600_000);
});
