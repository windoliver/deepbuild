import { expect, test } from 'vitest';
import { AC2, CLOTH, FULL, OBJECT_ROW, TWINS, arrayRow, caught, checkFixture, convertAlembic, isArray, jobChecks, output, plantRows, realConvert, reasonNames, writeCloth, type Case } from './helpers.ts';

const COLOUR_KEPT: Case = {
  source: FULL,
  honest: (paths) => [OBJECT_ROW, arrayRow(paths, 'uv'), arrayRow(paths, 'velocities'), arrayRow(paths, 'Cd'), arrayRow(paths, 'wetness')],
  plant: (paths) => [OBJECT_ROW, arrayRow(paths, 'uv'), arrayRow(paths, 'velocities'), arrayRow(paths, 'Cd', 'kept'), arrayRow(paths, 'wetness')],
  names: 'Cd',
};

test(`${AC2} a convert that marks Cd kept and writes no colour fails the job's checks, naming its path`, async () => {
  checkFixture();
  for (const twin of ['keptUnprobed', 'unnamed']) expect(await caught(TWINS[twin]!, COLOUR_KEPT), `planted twin ${twin} fails this criterion`).not.toEqual([]);
  expect(await caught(jobChecks, COLOUR_KEPT)).toEqual([]);
}, 600_000);

test(`${AC2} a planted real convert that marks Cd kept and writes no colour fails the job, naming Cd's path`, async () => {
  const planted = writeCloth(['uv', 'velocities', 'Cd', 'wetness'], ' Cd kept');
  const w = await realConvert([{ name: 'cloth-cd-kept.abc', bytes: planted, plant: plantRows((rows) => rows.map((r) => (isArray(r, 'Cd') ? { ...r, state: 'kept' } : r))) }]);
  const p = await convertAlembic(w, 'cloth-cd-kept.abc');
  console.log(JSON.stringify({ status: p.value.status, reason: p.value.reason }));
  expect(p.value.status, `the planted convert fails the job: ${p.text.slice(0, 1500)}`).toBe('failed');
  expect(reasonNames(p, 'Cd'), `the reason names ${CLOTH}'s Cd: ${p.text.slice(0, 1500)}`).toBe(true);
  expect(output(p, 'mesh'), 'no mesh output').toEqual({});
}, 3_600_000);
