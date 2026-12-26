import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, aboutX, assetOf, bitEqual, failsNaming, filesOf, localOf, missingFrames, none, place, readAll, refusedBefore, requireMetal, rigOf, sceneDoc,
  shownMatrix, useBin, useDir, view3d, worldOf, worldPath, writeDoc, type Asset, type Frame, type JsonObject, type Reading,
} from './helpers.ts';
import { HEAD_BASE_DEG, HEAD_LIMIT_DEG, NECK_REQUIRED, NECK_RIG, NOD_PEAK_DEG, headPitchDeg, neckGlb } from './rigs.ts';

const FPS = 100;
const FRAMES = 200;
const PEAK_FRAME = 100;
const BONES = NECK_RIG.map((n) => n.name);
const ABOVE_HEAD = BONES.filter((b) => b !== 'head');
const HEAD_LIMIT: JsonObject = { head_limit: { kind: 'limit', owner: 'walker#head', rot: [[-HEAD_LIMIT_DEG, HEAD_LIMIT_DEG], [-180, 180], [-180, 180]] } };

const nodDoc = (asset: Asset, nod: boolean, constraints: JsonObject | null): JsonObject => sceneDoc({
  title: `A base pose${nod ? ' with a nod added on the head only' : ''}${constraints ? ', the head limited to ±10°' : ''}`, span: '2s', fps: FPS, rig: rigOf(asset),
  clips: { base: 'base', nod: 'nod' },
  placements: { base: place('base'), ...(nod ? { nod: place('nod', { blend: 'add', only: ['head'] }) } : {}) },
  ...(constraints ? { constraints } : {}),
});

function headFailures(r: Reading, glb: Buffer, limit: number | null, what: string): string[] {
  const failures = [...refusedBefore(r, what), ...missingFrames(r, Array.from({ length: FRAMES }, (_, n) => n), what)];
  for (const f of r.frames ?? []) {
    const t = f.frame / FPS;
    const [neck, head] = [worldOf(f, 'neck'), worldOf(f, 'head')];
    if (!neck || !head) { failures.push(`${what}: at t = ${t.toFixed(2)} s ${neck ? 'walker#head' : 'walker#neck'} has no 16-number world`); continue; }
    const got = aboutX(localOf(neck, head));
    const want = headPitchDeg(glb, t, limit);
    if (!(Math.abs(got - want) <= 0.01)) failures.push(`${what}: walker#head at t = ${t.toFixed(2)} s is pitched ${got.toFixed(4)}°, not ${want.toFixed(4)}°`);
  }
  return failures;
}

function aboveHeadFailures(r: Reading, base: Reading, what: string): string[] {
  const failures = [...refusedBefore(r, what), ...refusedBefore(base, 'the base clip alone')];
  const alone = new Map<number, Frame>((base.frames ?? []).map((f) => [f.frame, f]));
  for (const f of r.frames ?? []) {
    for (const bone of ABOVE_HEAD) {
      const got = worldOf(f, bone);
      const want = alone.get(f.frame) && worldOf(alone.get(f.frame)!, bone);
      if (!got || !want || !bitEqual(got, want)) failures.push(`${what}: walker#${bone} at t = ${(f.frame / FPS).toFixed(2)} s reads ${got ? shownMatrix(got) : 'nothing'}, not the base clip's ${want ? shownMatrix(want) : 'unread world'} bit for bit`);
    }
  }
  return failures;
}

describe(`${AC[13]} a nod placed with blend: add and only: [head] over a base clip, then a limit {rot} on the head`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const run = async (constraints: JsonObject | null, planted?: string): Promise<{ glb: Buffer; nod: Reading; base: Reading }> => {
    const glb = neckGlb();
    const asset = await assetOf(dir(), glb, NECK_REQUIRED);
    const docs = [writeDoc(dir(), 'nod-added', nodDoc(asset, true, constraints)), writeDoc(dir(), 'base-alone', nodDoc(asset, false, null))];
    const [nod, base] = readAll(gpu(), dir(), docs.map((doc) => view3d({ doc, files: filesOf(asset), evaluate: BONES.map(worldPath), frames: FRAMES, fps: FPS })), planted);
    return { glb, nod: nod!, base: base! };
  };

  it(`${AC[13]} the nod pitches the head 14° at its peak within 0.01° and 6° plus the nod at each of 200 sampled times, and leaves the neck, spine and hips equal to the base clip bit for bit; a planted evaluator that ignores only on add placements turns the neck and fails, naming walker#neck`, async () => {
    requireMetal();
    const glb = neckGlb();
    expect(headPitchDeg(glb, PEAK_FRAME / FPS, null), 'the fixture: the head peaks at 6° + 8°').toBeCloseTo(HEAD_BASE_DEG + NOD_PEAK_DEG, 3);
    const clean = await run(null);
    none([...headFailures(clean.nod, clean.glb, null, 'the nod added on the head'), ...aboveHeadFailures(clean.nod, clean.base, 'the nod added on the head')], 'the nod added on the head only');
    const planted = await run(null, 'add_ignores_only');
    failsNaming([...headFailures(planted.nod, planted.glb, null, 'add_ignores_only'), ...aboveHeadFailures(planted.nod, planted.base, 'add_ignores_only')], ['walker#neck'], 'add_ignores_only');
  }, TIMEOUT);

  it(`${AC[13]} with a limit {rot} of ±10° on the head, the head reads 10° at the nod's peak and the limited sum at each of 200 sampled times within 0.01°; a planted evaluator that limits before it adds reads 14° and fails, naming walker#head`, async () => {
    requireMetal();
    const glb = neckGlb();
    expect(headPitchDeg(glb, PEAK_FRAME / FPS, HEAD_LIMIT_DEG), 'the fixture: the limited head peaks at 10°').toBeCloseTo(HEAD_LIMIT_DEG, 9);
    const clean = await run(HEAD_LIMIT);
    none(headFailures(clean.nod, clean.glb, HEAD_LIMIT_DEG, 'the nod limited on the head'), 'the head limited after the add');
    const planted = await run(HEAD_LIMIT, 'limit_before_add');
    failsNaming(headFailures(planted.nod, planted.glb, HEAD_LIMIT_DEG, 'limit_before_add'), ['walker#head'], 'limit_before_add');
  }, TIMEOUT);
});
