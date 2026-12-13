import { describe, expect, it } from 'vitest';
import { AC3, ABC_TOOL, TIMEOUT, abcToolOrBlocked, convertAlembic, openWorld, output, show, stored, storedReceipt, writeAlembicFiles, type Line, type Outcome, type World } from './helpers.ts';
import { CLOTH, objectIn, readSequence } from './sequence.ts';
import { leavesOutOfContents, marksKeptWritingNothing } from './twins.ts';

const ROPE = '/rope/ropeShape';
const SPRAY = '/spray/sprayShape';
const HONEST = 'mixed.abc';
const NO_POINTS = 'mixed-points-left-out.abc';
const CURVES_KEPT = 'mixed-curves-kept.abc';

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= (async () => {
    const bytes = await writeAlembicFiles([{ name: HONEST, fixture: 'mixed' }, { name: NO_POINTS, fixture: 'mixed' }, { name: CURVES_KEPT, fixture: 'mixed' }]);
    return openWorld([
      { name: HONEST, bytes: bytes[HONEST]! },
      { name: NO_POINTS, bytes: bytes[NO_POINTS]!, plant: leavesOutOfContents(SPRAY) },
      { name: CURVES_KEPT, bytes: bytes[CURVES_KEPT]!, plant: marksKeptWritingNothing(ROPE) },
    ]);
  })();
  return opened;
}

function failsTheJobsCheckNaming(ran: Outcome, path: string): void {
  expect(ran.value.status, `the planted convert fails the job: ${ran.text.slice(0, 1500)}`).toBe('failed');
  expect(ran.value.check, `the job's own output check fails it: ${ran.text.slice(0, 1500)}`).toBe('convert.glb');
  expect(String(ran.value.reason ?? ''), `the job's check names ${path}`).toContain(path);
}

describe(`${AC3} an Alembic file's mesh, curves and points each get one contents row`, () => {
  it(`${AC3} a file holding the cloth, one curves object and one points object converts with three contents rows: the mesh kept, the curves and the points dropped, each by its object path`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    const ran = await convertAlembic(w, HONEST);
    expect(ran.value.status, `the convert of ${HONEST} on ${ABC_TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const rows = storedReceipt(w, ran).contents as Line[] | undefined;
    expect(Array.isArray(rows), `the receipt holds contents: ${show(storedReceipt(w, ran))}`).toBe(true);
    const states = Object.fromEntries(rows!.map((r) => [String(r.path), `${String(r.kind)} ${String(r.state)}`]));
    expect(rows!.length, `the receipt's contents have three rows: ${show(rows, 2000)}`).toBe(3);
    expect(states, `the mesh is kept and the curves and the points dropped, by full object path: ${show(rows, 2000)}`).toEqual({ [CLOTH]: 'object kept', [ROPE]: 'object dropped', [SPRAY]: 'object dropped' });
    for (const path of [ROPE, SPRAY]) {
      const row = rows!.find((r) => r.path === path)!;
      expect(typeof row.why === 'string' && row.why.length > 0, `the dropped ${path} says why: ${show(row)}`).toBe(true);
    }
    const glb = stored(w, output(ran, 'mesh').sha256);
    expect(glb, `the evidence store holds the mesh output ${show(ran.value.outputs)}`).not.toBeNull();
    expect(objectIn(readSequence(glb!).frames[0], CLOTH), `the first frame draws ${CLOTH}`).toBeDefined();
  }, TIMEOUT);

  it(`${AC3} a planted convert that leaves the points object out of contents fails the job's check, naming its path`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    failsTheJobsCheckNaming(await convertAlembic(w, NO_POINTS), SPRAY);
  }, TIMEOUT);

  it(`${AC3} a planted convert that marks the curves kept and writes nothing for them fails the job's check, naming their path`, async () => {
    const w = await world();
    abcToolOrBlocked(w);
    failsTheJobsCheckNaming(await convertAlembic(w, CURVES_KEPT), ROPE);
  }, TIMEOUT);
});
