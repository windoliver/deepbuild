import { describe, expect, it } from 'vitest';
import { AC1, ABC_TOOL, TIMEOUT, abcToolOrBlocked, convertAlembic, openWorld, output, show, stored, storedReceipt, writeAlembicFiles, type Outcome, type World } from './helpers.ts';
import { CLOTH, CLOTH_VERTICES, carriesTransform, clothErrors, firstOff, objectIn, readSequence, said, sequenceNodes, type SampleError } from './sequence.ts';
import { appliesTransformSampleKToShapeSampleK, writesThirtyFps } from './twins.ts';

const HONEST = 'cloth.abc';
const THIRTY = 'cloth-thirty-fps.abc';
const SAMPLE_K = 'cloth-transform-sample-k.abc';

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= (async () => {
    const bytes = await writeAlembicFiles([{ name: HONEST, fixture: 'cloth' }, { name: THIRTY, fixture: 'cloth' }, { name: SAMPLE_K, fixture: 'cloth' }]);
    return openWorld([
      { name: HONEST, bytes: bytes[HONEST]! },
      { name: THIRTY, bytes: bytes[THIRTY]!, plant: writesThirtyFps },
      { name: SAMPLE_K, bytes: bytes[SAMPLE_K]!, plant: appliesTransformSampleKToShapeSampleK },
    ]);
  })();
  return opened;
}

function sampleErrorsOf(w: World, ran: Outcome): SampleError[] {
  const glb = stored(w, output(ran, 'mesh').sha256);
  expect(glb, `the evidence store holds the mesh output ${show(ran.value.outputs)}`).not.toBeNull();
  return clothErrors(readSequence(glb!));
}

function plantedFailsAtSampleOne(w: World, ran: Outcome, least: number, most: number): void {
  if (ran.value.status === 'failed') {
    expect(String(ran.value.reason ?? ''), `the planted convert's job fails naming sample 1: ${ran.text.slice(0, 1500)}`).toMatch(/\bsample 1\b/);
    return;
  }
  expect(ran.value.status, `the planted convert reaches the job: ${ran.text.slice(0, 1500)}`).toBe('done');
  const errors = sampleErrorsOf(w, ran);
  const off = firstOff(errors, 1e-5);
  expect(off?.sample, `the closed-form check fails first at sample 1: ${said(off)}`).toBe(1);
  expect(off!.error > least && off!.error < most, `sample 1 is between ${least} and ${most} m off: ${said(off)}`).toBe(true);
}

describe(`${AC1} an Alembic cloth of one topology converts to a 120-frame mesh sequence at 24 fps in world space`, () => {
  it(`${AC1} a 40 × 25 cloth with 120 shape samples at 24 a second under a transform moving 0.5 m/s along +X in 239 samples at 48 a second converts to 120 frames at 24 fps whose positions equal the closed form at every sample time within 1e-5 m`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    const ran = await convertAlembic(w, HONEST);
    expect(ran.value.status, `the convert of ${HONEST} on ${ABC_TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const glb = stored(w, output(ran, 'mesh').sha256);
    expect(glb, `the evidence store holds the mesh output ${show(ran.value.outputs)}`).not.toBeNull();
    const s = readSequence(glb!);
    const errors = clothErrors(s);
    expect(firstOff(errors, 1e-5), `every sample is within 1e-5 m of the closed form: ${said(firstOff(errors, 1e-5))}`).toBeUndefined();
    expect(s.frames.length, 'the sequence has 120 frames').toBe(120);
    expect(s.timing, 'the .glb\'s extras.sequence is 120 frames at 24 fps from 0 s').toEqual({ frame_rate: 24, start: 0, frames: 120 });
    const receipt = storedReceipt(w, ran);
    expect({ frame_rate: receipt.frame_rate, start: receipt.start, frames: receipt.frames }, `the receipt carries the same timing: ${show(receipt)}`).toEqual({ frame_rate: 24, start: 0, frames: 120 });
    const cloths = s.frames.map((f) => objectIn(f, CLOTH));
    expect(cloths.every((c) => c?.world.length === CLOTH_VERTICES), `every frame draws ${CLOTH} with ${CLOTH_VERTICES} vertices`).toBe(true);
    expect(new Set(cloths.map((c) => c?.indices)).size, 'every frame shares one indices accessor').toBe(1);
    expect(new Set(cloths.map((c) => c?.uv)).size, 'every frame shares one TEXCOORD_0 accessor').toBe(1);
    expect(cloths[0]?.uv, 'the cloth carries uv0').toBeTypeOf('number');
    expect(new Set(cloths.map((c) => c?.position)).size, 'every frame has its own POSITION accessor').toBe(120);
    expect(sequenceNodes(s).filter(carriesTransform).map((n) => n.name), 'no node carries a transform').toEqual([]);
  }, TIMEOUT);

  it(`${AC1} a planted convert that writes the sequence at 30 fps is more than 0.005 m off at sample 1 and fails, naming the sample`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    plantedFailsAtSampleOne(w, await convertAlembic(w, THIRTY), 0.005, Infinity);
  }, TIMEOUT);

  it(`${AC1} a planted convert that applies transform sample k to shape sample k is 0.0104 m off at sample 1 and fails, naming the sample`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    plantedFailsAtSampleOne(w, await convertAlembic(w, SAMPLE_K), 0.0104, 0.0105);
  }, TIMEOUT);
});
