import { expect, test } from 'vitest';
import { readGlbJson } from './glb.ts';
import { AC3, CLOTH, FULL, OBJECT_ROW, PLAIN, RATE, SAMPLES, TWINS, arrayRow, caught, checkFixture, contentsOf, convertAlembic, expectRows, isArray, jobChecks, output, plantRows, realConvert, reasonNames, stored, writeCloth, type Case } from './helpers.ts';

const UV_LEFT_OUT: Case = {
  source: PLAIN,
  honest: (paths) => [OBJECT_ROW, arrayRow(paths, 'uv')],
  plant: () => [OBJECT_ROW],
  names: 'uv',
};

test(`${AC3} the job's checks pass the plain cloth with #1990's row and a kept UV row, and fail a convert that leaves the UV set out`, async () => {
  checkFixture();
  for (const twin of ['arraysUnread', 'refusesKeptArrays']) expect(await caught(TWINS[twin]!, UV_LEFT_OUT), `planted twin ${twin} fails this criterion`).not.toEqual([]);
  expect(await caught(jobChecks, UV_LEFT_OUT)).toEqual([]);
}, 600_000);

test(`${AC3} the real convert of the plain cloth gives #1990's row and one kept UV row, and writes the sequence #1990 writes`, async () => {
  const planted = writeCloth(['uv'], ' uv left out');
  const w = await realConvert([
    { name: 'cloth-plain.abc', bytes: PLAIN },
    { name: 'cloth-arrays.abc', bytes: FULL },
    { name: 'cloth-no-uv-row.abc', bytes: planted, plant: plantRows((rows) => rows.filter((r) => !isArray(r, 'uv'))) },
  ]);
  const o = await convertAlembic(w, 'cloth-plain.abc');
  console.log(JSON.stringify({ status: o.value.status, contents: contentsOf(w, o) }));
  expect(o.value.status, o.text).toBe('done');
  expectRows(contentsOf(w, o), ['uv']);
  const mesh = stored(w, output(o, 'mesh').sha256);
  expect(mesh, 'the evidence store holds the mesh output').not.toBeNull();
  const json = readGlbJson(mesh!);
  expect(json.extras?.sequence).toEqual({ frame_rate: RATE, start: 0, frames: SAMPLES });
  const prims = (json.meshes as { primitives: { attributes: Record<string, number>; indices: number }[] }[]).map((m) => m.primitives[0]!);
  expect(prims).toHaveLength(SAMPLES);
  expect(new Set(prims.map((p) => Object.keys(p.attributes).sort().join())), 'every frame holds POSITION and TEXCOORD_0 only').toEqual(new Set(['POSITION,TEXCOORD_0']));
  expect(new Set(prims.map((p) => p.indices)).size, 'one shared indices accessor').toBe(1);
  expect(new Set(prims.map((p) => p.attributes.TEXCOORD_0)).size, 'one shared TEXCOORD_0 accessor').toBe(1);
  const full = await convertAlembic(w, 'cloth-arrays.abc');
  expect(full.value.status, full.text).toBe('done');
  expect(stored(w, output(full, 'mesh').sha256)?.equals(mesh!), 'the arrays the cloth drops change no byte of the sequence').toBe(true);
  const p = await convertAlembic(w, 'cloth-no-uv-row.abc');
  console.log(JSON.stringify({ status: p.value.status, reason: p.value.reason }));
  expect(p.value.status, `the planted convert fails the job: ${p.text.slice(0, 1500)}`).toBe('failed');
  expect(reasonNames(p, 'uv'), `the reason names ${CLOTH}'s uv: ${p.text.slice(0, 1500)}`).toBe(true);
}, 3_600_000);
