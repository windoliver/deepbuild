import { describe, expect, it } from 'vitest';
import { KEY_TIMES, SAMPLER_JOINTS, samplersGlb } from './fixtures.ts';
import { AC, SESSION_LAYER, TIMEOUT, framesOf, matrixOf, maxDiff, none, requireMetal, runGpu, sceneOf, useBins, useDir, view3dCall, writeAsset, writeDoc } from './helpers.ts';
import { GLTF_RULES, channelsOf, nodeIndex, readGlb, worldsAt, type Matrix, type SamplerRules } from './rig.ts';

const bins = useBins();
const dir = useDir();
const SAMPLE_FPS = 10;
const TIMES = Array.from({ length: 20 }, (_, n) => n / SAMPLE_FPS);
const ITEM = 'sampled';
const worldPath = (joint: string): string => `items/${ITEM}#${joint}/world`;

function reference(glb: Buffer, rules: SamplerRules): Map<string, Matrix[]> {
  const g = readGlb(glb);
  const clip = channelsOf(g, 'samplers');
  const out = new Map<string, Matrix[]>(SAMPLER_JOINTS.map((j) => [j, []]));
  for (const t of TIMES) {
    const worlds = worldsAt(g, clip, t, rules);
    for (const j of SAMPLER_JOINTS) out.get(j)!.push(worlds.get(nodeIndex(g, j))!);
  }
  return out;
}

function fixtureGuards(glb: Buffer): void {
  const between = TIMES.filter((t) => !KEY_TIMES.some((k) => Math.abs(k - t) < 1e-9));
  expect(between.length, 'the fixture: at least 15 of the 20 sampled times lie strictly between keys').toBeGreaterThanOrEqual(15);
  const right = reference(glb, GLTF_RULES);
  const wrongs: [string, Partial<SamplerRules>, string[]][] = [
    ['STEP read as LINEAR', { step: 'lerp' }, ['step_t']],
    ['slerp along the longer arc', { shortArc: false }, ['linear_r']],
    ['tangents not scaled by the key interval', { scaleTangents: false }, ['cubic_t', 'cubic_r']],
    ['rotations not normalized after the cubic', { normalizeCubic: false }, ['cubic_r']],
  ];
  for (const [name, rules, joints] of wrongs) {
    const wrong = reference(glb, { ...GLTF_RULES, ...rules });
    for (const j of joints) {
      const gap = Math.max(...TIMES.map((_, n) => maxDiff(wrong.get(j)![n]!, right.get(j)![n]!)));
      expect(gap, `the fixture: ${name} moves ${j}'s world by more than 0.01 at some sampled time`).toBeGreaterThan(0.01);
    }
  }
}

describe(`${AC[5]} glTF samplers between keys`, () => {
  it(`${AC[5]} STEP, LINEAR and CUBICSPLINE channels, with a shorter-arc slerp and tangents over uneven key intervals, give each joint's world within 1e-5 of an f64 reference at 20 times between keys`, () => {
    requireMetal();
    const glb = samplersGlb();
    fixtureGuards(glb);
    const out = dir();
    const asset = writeAsset(out, glb);
    const doc = writeDoc(out, 'samplers', sceneOf('Five sampled joints', asset.sha, [{ item: ITEM, clip: 'samplers', animation: 'samplers' }], SESSION_LAYER));
    const [reply] = runGpu(bins.gpu(), out, [view3dCall(doc, asset, { size: [320, 240], frames: TIMES.length, fps: SAMPLE_FPS, evaluate: SAMPLER_JOINTS.map(worldPath) })]);
    const frames = framesOf(reply!, 'the sampled joints played');
    expect(frames.map((f) => f.frame), 'the run draws frames 0 to 19').toEqual(TIMES.map((_, n) => n));
    const want = reference(glb, GLTF_RULES);
    const failures: string[] = [];
    for (const f of frames) {
      for (const j of SAMPLER_JOINTS) {
        const got = matrixOf(f.values[worldPath(j)]);
        const at = `bone ${j} at t = ${TIMES[f.frame]!.toFixed(2)} s`;
        if (!got) { failures.push(`${at}: ${worldPath(j)} holds no 16-number matrix: ${JSON.stringify(f.values[worldPath(j)] ?? null).slice(0, 200)}`); continue; }
        const d = maxDiff(got, want.get(j)![f.frame]!);
        if (d > 1e-5) failures.push(`${at}: its world is ${d.toExponential(3)} from the f64 reference (got ${got.map((x) => x.toFixed(5)).join(', ')}; want ${want.get(j)![f.frame]!.map((x) => x.toFixed(5)).join(', ')})`);
      }
    }
    none(failures, 'each sampled joint against the f64 reference');
  }, TIMEOUT);
});
