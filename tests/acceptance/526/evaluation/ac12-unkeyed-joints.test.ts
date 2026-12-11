import { describe, expect, it } from 'vitest';
import { CHAIN, CHAIN_T, chainGlb } from './fixtures.ts';
import { AC, SESSION_LAYER, TIMEOUT, failsNaming, framesOf, matrixOf, maxDiff, none, requireMetal, runGpu, sceneOf, useBins, useDir, view3dCall, writeAsset, writeDoc, type GpuPlanted } from './helpers.ts';
import { channelsOf, nodeIndex, readGlb, worldsAt, type Matrix } from './rig.ts';

const bins = useBins();
const dir = useDir();
const SAMPLE_FPS = 10;
const TIMES = Array.from({ length: 20 }, (_, n) => n / SAMPLE_FPS);
const ITEM = 'chain';
const worldPath = (joint: string): string => `items/${ITEM}#${joint}/world`;

function reference(glb: Buffer, t: number): Record<(typeof CHAIN)[number], Matrix> {
  const g = readGlb(glb);
  const worlds = worldsAt(g, channelsOf(g, 'bend'), t);
  return { first: worlds.get(nodeIndex(g, 'first'))!, second: worlds.get(nodeIndex(g, 'second'))!, third: worlds.get(nodeIndex(g, 'third'))! };
}

function fixtureGuards(glb: Buffer): void {
  const g = readGlb(glb);
  expect(channelsOf(g, 'bend').map((c) => `${c.node}/${c.path}`), 'the fixture: the clip keys only the third joint\'s rotation').toEqual([`${nodeIndex(g, 'third')}/rotation`]);
  const skin = g.json.skins[0] as { joints: number[] };
  expect(skin.joints[nodeIndex(g, 'third')], 'the fixture: the third joint\'s node index names another joint by list position').not.toBe(nodeIndex(g, 'third'));
  const at = reference(glb, 1.2);
  expect([...at.first.slice(12, 15), ...at.second.slice(12, 15)], 'the fixture: the first two joints sit at 1 m along x, then 1 m along y').toEqual([...CHAIN_T.first, 1, 1, 0]);
}

function played(planted?: GpuPlanted): string[] {
  const glb = chainGlb();
  fixtureGuards(glb);
  const out = dir();
  const asset = writeAsset(out, glb);
  const doc = writeDoc(out, 'chain', sceneOf('A three-joint chain bending its third joint', asset.sha, [{ item: ITEM, clip: 'bend', animation: 'bend' }], SESSION_LAYER));
  const [reply] = runGpu(bins.gpu(), out, [view3dCall(doc, asset, { size: [320, 240], frames: TIMES.length, fps: SAMPLE_FPS, evaluate: CHAIN.map(worldPath) })], planted);
  const frames = framesOf(reply!, `the chain played${planted ? ` under ${planted}` : ''}`);
  expect(frames.map((f) => f.frame), 'the run draws frames 0 to 19').toEqual(TIMES.map((_, n) => n));
  const failures: string[] = [];
  for (const f of frames) {
    const t = TIMES[f.frame]!;
    const want = reference(glb, t);
    for (const j of CHAIN) {
      const got = matrixOf(f.values[worldPath(j)]);
      const at = `bone ${j} at t = ${t.toFixed(2)} s`;
      if (!got) { failures.push(`${at}: ${worldPath(j)} holds no 16-number matrix`); continue; }
      const d = maxDiff(got, want[j]);
      if (d > 1e-6) failures.push(`${at}: its world is ${d.toExponential(3)} from the f64 reference (translation ${got.slice(12, 15).map((x) => x.toFixed(6)).join(', ')}, want ${want[j].slice(12, 15).map((x) => x.toFixed(6)).join(', ')})`);
    }
  }
  return failures;
}

describe(`${AC[12]} joints no channel keys keep their node transforms, and channels reach joints by node`, () => {
  it(`${AC[12]} a clip keying only the third joint plays the first two at 1 m along x and along y and the third at its keyed rotation, within 1e-6 of an f64 reference at 20 times`, () => {
    requireMetal();
    none(played(), 'the chain against the f64 reference');
  }, TIMEOUT);

  it(`${AC[12]} planted unkeyed_joints_identity sets the unkeyed joints to identity and fails, naming the first joint`, () => {
    requireMetal();
    failsNaming(played('unkeyed_joints_identity'), ['bone first', 'bone second'], 'the planted sampler that sets unkeyed joints to identity');
  }, TIMEOUT);

  it(`${AC[12]} planted channels_by_position maps the channel to the joint at its node index's list position and fails, naming the joint`, () => {
    requireMetal();
    failsNaming(played('channels_by_position'), ['bone second', 'bone third'], 'the planted sampler that maps channels to joints by list position');
  }, TIMEOUT);
});
