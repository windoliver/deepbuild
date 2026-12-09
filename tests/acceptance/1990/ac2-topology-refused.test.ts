import { describe, expect, it } from 'vitest';
import { AC2, ABC_TOOL, TIMEOUT, abcToolOrBlocked, convertAlembic, openWorld, output, show, stored, storedGlbs, writeAlembicFiles, type Outcome, type World } from './helpers.ts';
import { readSequence } from './sequence.ts';
import { keepsFirstSampleTopology } from './twins.ts';

const BLOB = '/blob/blobShape';
const HONEST = 'blob.abc';
const FIRST_TOPOLOGY = 'blob-first-topology.abc';

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= (async () => {
    const bytes = await writeAlembicFiles([{ name: HONEST, fixture: 'blob' }, { name: FIRST_TOPOLOGY, fixture: 'blob' }]);
    return openWorld([
      { name: HONEST, bytes: bytes[HONEST]! },
      { name: FIRST_TOPOLOGY, bytes: bytes[FIRST_TOPOLOGY]!, plant: keepsFirstSampleTopology(BLOB) },
    ]);
  })();
  return opened;
}

function refusalFindings(ran: Outcome, glbsBefore: string[], glbsAfter: string[]): string[] {
  const reason = String(ran.value.reason ?? '');
  const found: string[] = [];
  if (ran.value.status !== 'failed') found.push(`the convert is ${String(ran.value.status)}, not failed`);
  if (!reason.includes(BLOB)) found.push(`the reason doesn't name the object ${BLOB}`);
  if (!/\bsample 1\b/.test(reason)) found.push('the reason doesn\'t name the second sample as sample 1');
  if (output(ran, 'mesh').sha256 !== undefined) found.push('the answer holds a mesh output');
  if (glbsAfter.length !== glbsBefore.length || glbsAfter.some((g, i) => g !== glbsBefore[i])) found.push(`the evidence store gained a .glb: ${glbsAfter.filter((g) => !glbsBefore.includes(g)).join(', ')}`);
  return found;
}

describe(`${AC2} an Alembic mesh whose vertex count changes between samples is refused`, () => {
  it(`${AC2} a mesh with 4, 5 and 4 vertices in its three samples is refused, naming the object and the second sample, and writes no asset`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    const before = storedGlbs(w);
    const ran = await convertAlembic(w, HONEST);
    expect(refusalFindings(ran, before, storedGlbs(w)), `the convert of ${HONEST} on ${ABC_TOOL} is refused naming ${BLOB} and sample 1, with no asset: ${ran.text.slice(0, 1500)}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC2} a planted convert that keeps the first sample's topology writes a 4-vertex sequence that passes the probe and fails this criterion`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    const before = storedGlbs(w);
    const ran = await convertAlembic(w, FIRST_TOPOLOGY);
    expect(ran.value.status, `the planted 4-vertex sequence passes the probe: ${ran.text.slice(0, 1500)}`).toBe('done');
    const glb = stored(w, output(ran, 'mesh').sha256);
    expect(glb, `the evidence store holds the planted mesh output ${show(ran.value.outputs)}`).not.toBeNull();
    const counts = readSequence(glb!).frames.map((f) => f.find((o) => o.name === BLOB)?.world.length);
    expect(counts, 'the planted sequence draws 4 vertices in each of its three frames').toEqual([4, 4, 4]);
    expect(refusalFindings(ran, before, storedGlbs(w)).length, 'the refusal criterion fails on the planted convert').toBeGreaterThan(0);
  }, TIMEOUT);
});
