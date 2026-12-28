import { describe, expect, it } from 'vitest';
import { meshProbeFindings, readSequence, sequenceGlb, type Vec3 } from './glb.ts';
import { ABC_TOOL, TIMEOUT, abcToolOrBlocked, answersFor, convertAlembic, fromB64, openWorld, show, storedGlbs, writeBlobFiles, type Answer, type Outcome, type Plant, type World } from './world.ts';

const AC2 = 'AC2 #1990.dc86c6af';
const BLOB = '/blob/blobShape';
const HONEST = 'blob.abc';
const FIRST_TOPOLOGY = 'blob-first-topology.abc';

const BLOB_SAMPLES: Vec3[][] = [
  [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]],
  [[0, 0, 0], [0, 0, 1], [0.5, 0, 1.5], [1, 0, 1], [1, 0, 0]],
  [[0, 0.1, 0], [0, 0.1, 1], [1, 0.1, 1], [1, 0.1, 0]],
];

const keepsFirstSampleTopology: Plant = async () => {
  const kept = BLOB_SAMPLES[0]!.length;
  const mesh = sequenceGlb(BLOB, BLOB_SAMPLES.map((points) => points.slice(0, kept)), [0, 1, 2, 0, 2, 3], 24);
  const receipt = { tool: ABC_TOOL, frame_rate: 24, start: 0, frames: BLOB_SAMPLES.length, contents: [{ path: BLOB, kind: 'object', state: 'kept', why: 'written with its first sample\'s topology' }] };
  return { status: 200, body: { outputs: { mesh: mesh.toString('base64'), receipt: Buffer.from(JSON.stringify(receipt)).toString('base64') } } };
};

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= (async () => {
    const bytes = await writeBlobFiles([HONEST, FIRST_TOPOLOGY]);
    return openWorld([
      { name: HONEST, bytes: bytes[HONEST]! },
      { name: FIRST_TOPOLOGY, bytes: bytes[FIRST_TOPOLOGY]!, plant: keepsFirstSampleTopology },
    ]);
  })();
  return opened;
}

const meshesWritten = (answers: Answer[]): Buffer[] => answers.map((a) => fromB64(a.body?.outputs?.mesh)).filter((b) => b.length > 0);

function refusalFindings(ran: Outcome, answers: Answer[], glbsBefore: string[], glbsAfter: string[]): string[] {
  const reason = String(ran.value.reason ?? '');
  const found: string[] = [];
  if (ran.value.status !== 'failed') found.push(`the convert job is ${String(ran.value.status)}, not failed`);
  if (!reason.includes(BLOB)) found.push(`the reason doesn't name the object ${BLOB}`);
  if (!/\bsample 1\b/.test(reason)) found.push('the reason doesn\'t name the second sample as sample 1');
  if (ran.value.outputs?.mesh !== undefined) found.push(`the job answers a mesh output ${show(ran.value.outputs.mesh)}`);
  const gained = glbsAfter.filter((g) => !glbsBefore.includes(g));
  if (gained.length) found.push(`the evidence store gained a .glb: ${gained.join(', ')}`);
  const wrote = meshesWritten(answers);
  if (wrote.length) found.push(`the convert wrote a mesh for the source in ${wrote.length} of its ${answers.length} answers at run {url}`);
  return found;
}

describe(`${AC2} an Alembic mesh whose vertex count changes between samples is refused and writes no asset`, () => {
  it(`${AC2} a mesh with 4, 5 and 4 vertices in its three samples is refused, naming the object and the second sample, and writes no asset`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    const before = storedGlbs(w);
    const ran = await convertAlembic(w, HONEST);
    const answers = answersFor(w, HONEST);
    expect(refusalFindings(ran, answers, before, storedGlbs(w)), `the convert of ${HONEST} on ${ABC_TOOL} is refused naming ${BLOB} and sample 1, and no asset is written: ${ran.text.slice(0, 1500)}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC2} a planted convert that keeps the first sample's topology writes a 4-vertex sequence that passes the probe, and fails this criterion`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    const before = storedGlbs(w);
    const ran = await convertAlembic(w, FIRST_TOPOLOGY);
    const answers = answersFor(w, FIRST_TOPOLOGY);
    const written = meshesWritten(answers);
    expect(written.length, `the job ran the planted convert on ${FIRST_TOPOLOGY} at run {url} and it wrote a mesh: ${ran.text.slice(0, 1500)}`).toBeGreaterThan(0);
    expect(meshProbeFindings(written[0]!), 'the planted .glb is a well-formed mesh the probe reads').toEqual([]);
    const frames = readSequence(written[0]!).frames.map((f) => f.find((o) => o.name === BLOB)?.positions.length);
    expect(frames, `the planted sequence draws ${BLOB} with 4 vertices in each of its three frames`).toEqual([4, 4, 4]);
    expect(refusalFindings(ran, answers, before, storedGlbs(w)), 'the refusal criterion fails on the planted convert').not.toEqual([]);
  }, TIMEOUT);
});
