import { describe, expect, it } from 'vitest';
import { probeSequence } from './glb.ts';
import { AC2, ABC_TOOL, TIMEOUT, abcToolOrBlocked, convertAlembic, fromB64, gained, openWorld, output, show, storedGlbs, writeBlobFiles, type Outcome, type World } from './helpers.ts';
import { keepsFirstSampleTopology, type Answer } from './twins.ts';

const BLOB = '/blob/blobShape';
const HONEST = 'blob.abc';
const FIRST_TOPOLOGY = 'blob-first-topology.abc';

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= (async () => {
    const bytes = await writeBlobFiles([HONEST, FIRST_TOPOLOGY]);
    return openWorld([
      { name: HONEST, bytes: bytes[HONEST]! },
      { name: FIRST_TOPOLOGY, bytes: bytes[FIRST_TOPOLOGY]!, plant: keepsFirstSampleTopology(BLOB) },
    ]);
  })();
  return opened;
}

interface Converted { ran: Outcome; gained: string[] }
async function converted(w: World, file: string): Promise<Converted> {
  const before = storedGlbs(w);
  const ran = await convertAlembic(w, file);
  return { ran, gained: gained(before, storedGlbs(w)) };
}
let plantedRun: Promise<Converted> | undefined;
async function planted(): Promise<{ w: World; run: Converted; answers: Answer[] }> {
  const w = await world();
  abcToolOrBlocked(w);
  plantedRun ??= converted(w, FIRST_TOPOLOGY);
  const run = await plantedRun;
  return { w, run, answers: w.planted[FIRST_TOPOLOGY]! };
}

interface Refusal { answered: string; refused: boolean; reason: string; mesh: boolean; gained: string[] }
function refusalFindings(r: Refusal): string[] {
  const found: string[] = [];
  if (!r.refused) found.push(`${r.answered}, not a refusal`);
  if (!r.reason.includes(BLOB)) found.push(`the reason doesn't name the object ${BLOB}`);
  if (!/\bsample 1\b/.test(r.reason)) found.push('the reason doesn\'t name the second sample as sample 1');
  if (r.mesh) found.push('a mesh is written');
  if (r.gained.length) found.push(`the evidence store gained a .glb: ${r.gained.join(', ')}`);
  return found;
}
const jobRefusal = ({ ran, gained: added }: Converted): Refusal => ({
  answered: `the convert is ${String(ran.value.status)}`, refused: ran.value.status === 'failed', reason: String(ran.value.reason ?? ''), mesh: output(ran, 'mesh').sha256 !== undefined, gained: added,
});
const toolRefusal = (a: Answer): Refusal => ({
  answered: `the tool answered ${a.status}`, refused: a.status !== 200, reason: String(a.body.error ?? ''), mesh: fromB64(a.body.outputs?.mesh).length > 0, gained: [],
});

describe(`${AC2} an Alembic mesh whose vertex count changes between samples is refused`, () => {
  it(`${AC2} a mesh with 4, 5 and 4 vertices in its three samples is refused, naming the object and the second sample, and writes no asset`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    const run = await converted(w, HONEST);
    expect(refusalFindings(jobRefusal(run)), `the convert of ${HONEST} on ${ABC_TOOL} is refused naming ${BLOB} and sample 1, with no asset: ${run.ran.text.slice(0, 1500)}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC2} a planted convert that keeps the first sample's topology answers a 4-vertex sequence the probe reads, which this criterion's refusal rejects`, async () => {
    const { answers } = await planted();
    expect(answers.length, 'the hub called the planted convert on the blob').toBeGreaterThan(0);
    const answer = answers[0]!;
    const probed = probeSequence(fromB64(answer.body.outputs?.mesh), BLOB);
    expect(probed.findings, `the planted answer is a well-formed mesh sequence the probe reads: ${show(answer.body).slice(0, 300)}`).toEqual([]);
    expect(probed.vertices, 'the planted sequence draws the blob with 4 vertices in each of its three frames').toEqual([[4], [4], [4]]);
    expect(refusalFindings(toolRefusal(answer)), 'this criterion\'s refusal rejects the planted answer').toEqual(expect.arrayContaining(['the tool answered 200, not a refusal', 'a mesh is written']));
  }, TIMEOUT);

  it(`${AC2} the hub fails the planted convert's 4-vertex sequence at convert's own output check and keeps no asset`, async () => {
    const { run, answers } = await planted();
    expect(answers.length, 'the hub called the planted convert on the blob').toBeGreaterThan(0);
    const { ran } = run;
    expect(ran.value.status, `the planted convert's job fails: ${ran.text.slice(0, 1500)}`).toBe('failed');
    expect(ran.value.check, `the planted convert's job fails at convert's output check: ${ran.text.slice(0, 1500)}`).toBe('convert.glb');
    expect(output(ran, 'mesh').sha256, 'the failed job names no mesh output').toBeUndefined();
    expect(run.gained, 'the evidence store gains no .glb from the planted convert').toEqual([]);
  }, TIMEOUT);
});
