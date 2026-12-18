import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { INVENTORY, POINT_NORMALS, TRIANGLE_NORMALS, pointersOf } from './fixtures.mjs';
import {
  STATES, TEST_MS, brief, contentsOf, importedNormals, inventory, judgeFails, judgePasses, none, onceProblems, probeOne, rowAt, rowProblems, tidy,
} from './helpers.mjs';

after(tidy);

const POINT = '/meshes/0/primitives/1';
const slug = (name) => name.replace(/[^A-Za-z0-9]+/g, '-');
const honestRows = (pointers) => pointers.map((path) => ({ path, kind: 'planted', state: 'dropped', why: 'a planted row' }));

function specialProblems(rows, special) {
  return Object.entries(special).flatMap(([path, states]) => {
    const row = rowAt(rows, path);
    if (!row) return [];
    const found = [];
    if (!states.includes(row.state)) found.push(`${path}'s row says ${brief(row.state)}, not ${states.join(' or ')}`);
    if (typeof row.why !== 'string' || !row.why.trim()) found.push(`${path}'s row gives no reason in why`);
    return found;
  });
}

for (const fixture of INVENTORY) {
  test(`AC1 #1995.fc2cf2e5 ${fixture.name}: asset.inventory counts the file's JSON pointers and the import receipt's rows, their difference is 0 and each pointer has one row`, { timeout: TEST_MS }, async () => {
    const pointers = pointersOf(fixture.doc);
    judgePasses(onceProblems(honestRows(pointers), pointers, 'the pointer'), 'one row for each pointer');
    judgeFails(onceProblems(honestRows(pointers).slice(1), pointers, 'the pointer'), pointers[0], 'a receipt without its first row');
    judgeFails(onceProblems([...honestRows(pointers), honestRows(pointers)[0]], pointers, 'the pointer'), pointers[0], 'a receipt with its first row twice');
    for (const path of Object.keys(fixture.special)) if (!pointers.includes(path)) judgePasses([`the fixture holds no ${path}`], `the ${fixture.name} fixture`);

    const entry = probeOne(fixture.glb, slug(fixture.name));
    const rows = contentsOf(entry, fixture.name);
    const verdict = await inventory(fixture.glb, entry);
    const mine = [...rowProblems(rows, STATES), ...onceProblems(rows, pointers, 'the pointer')];
    const balanced = verdict.outcome === 'passed' && Number.isInteger(verdict.pointers) && verdict.pointers === verdict.rows;
    assert.ok(balanced, `${fixture.name}: asset.inventory doesn't count the file's pointers and the receipt's rows with a difference of 0: ${verdict.shown}\n  this suite's own walk of the file: ${mine.join('; ') || 'each of its pointers has one row'}`);
    assert.ok(verdict.pointers >= pointers.length, `${fixture.name}: asset.inventory counts ${verdict.pointers} pointers, where the file holds at least ${pointers.length}: ${verdict.shown}`);
    none(mine, `${fixture.name}: each of the file's ${pointers.length} pointers has one row`);
    none(specialProblems(rows, fixture.special), `${fixture.name}: what the import couldn't hold is a row that says dropped or refused, with its reason`);

    const target = Object.keys(fixture.special)[0] ?? '/nodes/0';
    const without = await inventory(fixture.glb, { ...entry, contents: rows.filter((row) => row.path !== target) });
    assert.ok(without.outcome === 'failed' && without.messages.some((m) => m.includes(target)), `${fixture.name}: asset.inventory passes a receipt with ${target}'s row taken out, or fails it without naming ${target}: ${without.shown}`);
    assert.equal(without.pointers - without.rows, 1, `${fixture.name}: with ${target}'s row taken out, asset.inventory's pointers and rows differ by ${without.pointers - without.rows}, not 1: ${without.shown}`);
    const twice = await inventory(fixture.glb, { ...entry, contents: [...rows, rowAt(rows, '/scenes/0')] });
    assert.ok(twice.outcome === 'failed' && twice.messages.some((m) => m.includes('/scenes/0')), `${fixture.name}: asset.inventory passes a receipt with /scenes/0's row twice, or fails it without naming /scenes/0: ${twice.shown}`);
  });
}

const close = (a, b) => Array.isArray(a) && a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) <= 1e-6);

function normalsOf(answer, k) {
  const node = (answer?.nodes ?? []).find((n) => n.index === 0);
  return (node?.primitives ?? []).find((p) => p.index === k)?.normals;
}

function normalsProblems(rows, answer) {
  const found = [];
  const control = rowAt(rows, '/meshes/0/primitives/0/attributes/NORMAL');
  if (control?.state !== 'kept') found.push(`the triangle's NORMAL (/meshes/0/primitives/0/attributes/NORMAL), which the import reads, has no kept row: ${brief(control ?? null)}`);
  const decoded = normalsOf(answer, 0);
  if (!Array.isArray(decoded) || decoded.length !== TRIANGLE_NORMALS.length || !TRIANGLE_NORMALS.every((n, i) => close(decoded[i], n))) {
    found.push(`the triangle's NORMAL decodes to ${brief(decoded ?? null, 300)}, not the file's ${JSON.stringify(TRIANGLE_NORMALS)} within 1e-6`);
  }
  for (const path of [POINT, `${POINT}/attributes/NORMAL`]) {
    const row = rowAt(rows, path);
    if (!row) found.push(`${path} has no row`);
    else if (row.state !== 'kept' && (typeof row.why !== 'string' || !row.why.trim())) found.push(`${path} is ${row.state} with no reason`);
  }
  if (rowAt(rows, `${POINT}/attributes/NORMAL`)?.state === 'kept') {
    const points = normalsOf(answer, 1);
    if (!Array.isArray(points) || points.length !== 2 || !POINT_NORMALS.every((n, i) => close(points[i], n))) {
      found.push(`${POINT}/attributes/NORMAL is kept, and its NORMAL decodes to ${brief(points ?? null, 300)}, not the file's ${JSON.stringify(POINT_NORMALS)}`);
    }
  }
  return found;
}

test('AC1 #1995.fc2cf2e5 the point primitive with two different unit normals: a row count that balances is not enough, each kept NORMAL decodes to the file\'s values and the supported triangle is the positive control', { timeout: TEST_MS }, () => {
  const fixture = INVENTORY.find((f) => f.name === 'a point primitive');
  const listed = [
    { path: '/meshes/0/primitives/0/attributes/NORMAL', kind: 'attribute', state: 'kept', why: '' },
    { path: POINT, kind: 'primitive', state: 'dropped', why: 'points are not drawn' },
    { path: `${POINT}/attributes/NORMAL`, kind: 'attribute', state: 'dropped', why: 'its primitive is dropped' },
  ];
  const right = { nodes: [{ index: 0, primitives: [{ index: 0, normals: TRIANGLE_NORMALS }] }] };
  const first = { nodes: [{ index: 0, primitives: [{ index: 0, normals: TRIANGLE_NORMALS.map(() => TRIANGLE_NORMALS[0]) }] }] };
  judgePasses(normalsProblems(listed, right), 'the right import');
  judgeFails(normalsProblems(listed, first), 'NORMAL', 'a reader that fills every normal with the first vector');
  judgeFails(normalsProblems(listed.map((r) => (r.path === `${POINT}/attributes/NORMAL` ? { ...r, state: 'kept' } : r)), right), `${POINT}/attributes/NORMAL`, 'a kept point NORMAL the import never decoded');
  judgeFails(normalsProblems(listed.map((r) => (r.path === POINT ? { ...r, why: '' } : r)), right), POINT, 'a dropped point primitive with no reason');

  const entry = probeOne(fixture.glb, 'point-normals');
  const rows = contentsOf(entry, 'the point primitive fixture');
  const answer = importedNormals(fixture.glb, 'point-normals');
  assert.ok(!('refused' in answer), `the import refuses the point primitive fixture, whose triangle it reads: ${brief(answer)}`);
  none(normalsProblems(rows, answer), 'the point primitive fixture: each row matches what the import decoded');
});
