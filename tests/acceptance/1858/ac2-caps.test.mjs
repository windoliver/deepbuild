import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, checkCore, envelope, refusedAt, shown } from './helpers.mjs';

test(`${AC.ac2} a cap written as a string, frame_gpu_ms "1", is refused out_of_range naming budget/frame_gpu_ms`, { timeout: 3_600_000 }, () => {
  const [result] = checkCore([envelope('closed-budget-string-cap', { budget: { class: 'figure', frame_gpu_ms: '1' } })]);
  const { hit } = refusedAt(result, 'budget/frame_gpu_ms', 'out_of_range');
  assert.ok(hit, `budget: {class: "figure", frame_gpu_ms: "1"} is refused out_of_range at budget/frame_gpu_ms; the check returned ${shown(result.issues)}`);
  assert.equal(result.ok, false, 'a refused document does not check clean');
});

test(`${AC.ac2} an unknown budget member, verts, is refused unknown_field naming budget/verts`, { timeout: 3_600_000 }, () => {
  const [result] = checkCore([envelope('closed-budget-verts', { budget: { class: 'figure', verts: 10 } })]);
  const { hit } = refusedAt(result, 'budget/verts', 'unknown_field');
  assert.ok(hit, `budget: {class: "figure", verts: 10} is refused unknown_field at budget/verts; the check returned ${shown(result.issues)}`);
  assert.equal(result.ok, false, 'a refused document does not check clean');
});
