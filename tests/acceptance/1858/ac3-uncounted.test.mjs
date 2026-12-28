import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, checkCore, envelope, refusedAt, shown } from './helpers.mjs';

const CAPS = ['vertices', 'items', 'instances', 'insets', 'voices', 'effects_gpu_ms', 'ambient_fps', 'build_ms', 'rebuild_ms'];

for (const cap of CAPS) {
  test(`${AC.ac3} budget ${cap}, a cap the design lists that this build doesn't count, is refused unknown_field naming budget/${cap}, with a reason other than a typo's`, { timeout: 3_600_000 }, () => {
    const [result, typo] = checkCore([
      envelope(`closed-budget-${cap.replaceAll('_', '-')}`, { budget: { class: 'figure', [cap]: 10 } }),
      envelope('closed-budget-verts', { budget: { class: 'figure', verts: 10 } }),
    ]);
    const { hit } = refusedAt(result, `budget/${cap}`, 'unknown_field');
    assert.ok(hit, `budget: {class: "figure", ${cap}: 10} is refused unknown_field at budget/${cap}; the check returned ${shown(result.issues)}`);
    assert.equal(result.ok, false, 'a refused document does not check clean');
    const typoHit = refusedAt(typo, 'budget/verts', 'unknown_field').hit;
    assert.ok(typoHit, `the typo verts is refused unknown_field at budget/verts too; the check returned ${shown(typo.issues)}`);
    assert.notEqual(hit.what, typoHit.what, `the refusal of ${cap} says this build doesn't count it, which a typo's reason doesn't: both read ${shown(hit.what)}`);
  });
}
