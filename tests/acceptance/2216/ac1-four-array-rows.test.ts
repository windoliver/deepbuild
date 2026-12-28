import { expect, test } from 'vitest';
import { AC1, CLOTH, FULL, OBJECT_ROW, TWINS, arrayRow, caught, checkFixture, contentsOf, convertAlembic, expectRows, isArray, jobChecks, output, plantRows, realConvert, reasonNames, writeCloth, type Case } from './helpers.ts';

const VELOCITIES_LEFT_OUT: Case = {
  source: FULL,
  honest: (paths) => [OBJECT_ROW, arrayRow(paths, 'uv'), arrayRow(paths, 'velocities'), arrayRow(paths, 'Cd'), arrayRow(paths, 'wetness')],
  plant: (paths) => [OBJECT_ROW, arrayRow(paths, 'uv'), arrayRow(paths, 'Cd'), arrayRow(paths, 'wetness')],
  names: 'velocities',
};

test(`${AC1} the job's checks pass the cloth's four array rows and fail a convert that leaves the velocities out of contents, naming their path`, async () => {
  checkFixture();
  for (const twin of ['arraysUnread', 'unnamed']) expect(await caught(TWINS[twin]!, VELOCITIES_LEFT_OUT), `planted twin ${twin} fails this criterion`).not.toEqual([]);
  expect(await caught(jobChecks, VELOCITIES_LEFT_OUT)).toEqual([]);
}, 600_000);

test(`${AC1} the real convert of the cloth with uv, velocities, Cd and wetness gives four more contents rows, and its planted twin without the velocities fails`, async () => {
  const planted = writeCloth(['uv', 'velocities', 'Cd', 'wetness'], ' velocities left out');
  const w = await realConvert([
    { name: 'cloth-arrays.abc', bytes: FULL },
    { name: 'cloth-no-velocities-row.abc', bytes: planted, plant: plantRows((rows) => rows.filter((r) => !isArray(r, 'velocities'))) },
  ]);
  const o = await convertAlembic(w, 'cloth-arrays.abc');
  console.log(JSON.stringify({ status: o.value.status, contents: contentsOf(w, o) }));
  expect(o.value.status, o.text).toBe('done');
  expectRows(contentsOf(w, o), ['uv', 'velocities', 'Cd', 'wetness']);
  const p = await convertAlembic(w, 'cloth-no-velocities-row.abc');
  console.log(JSON.stringify({ status: p.value.status, reason: p.value.reason }));
  expect(p.value.status, `the planted convert fails the job: ${p.text.slice(0, 1500)}`).toBe('failed');
  expect(reasonNames(p, 'velocities'), `the reason names ${CLOTH}'s velocities: ${p.text.slice(0, 1500)}`).toBe(true);
  expect(output(p, 'mesh'), 'no mesh output').toEqual({});
}, 3_600_000);
