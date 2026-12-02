import assert from 'node:assert/strict';
import test from 'node:test';
import { AC, check, clean, refusedAt, shown, vectorDoc } from './helpers.mjs';

// The item's ID differs between the two tests, so the path names the item, not a fixed word.
const cases = [
  { param: 'lines', value: { '#000': 'brush' }, id: 'mark' },
  { param: 'hotspot', value: [4, 4], id: 'pin' },
];

for (const { param, value, id } of cases) {
  test(`${AC.ac1} a vector@1 item with ${param}: ${shown(value)} is refused module_missing naming items/${id}/params/${param}, where the same item without it checks clean`, { timeout: 3_600_000 }, () => {
    const [without, withParam] = check([
      vectorDoc(`vector-no-${param}`, id),
      vectorDoc(`vector-${param}`, id, { [param]: value }),
    ]);
    assert.ok(clean(without), `the same document without ${param} checks clean: ${shown(without.issues)}`);
    const path = `items/${id}/params/${param}`;
    const { hit, at } = refusedAt(withParam, path, 'module_missing');
    assert.ok(hit, `${param}: ${shown(value)} is refused module_missing (error) at ${path}; at that path the check returned ${shown(at)}, in all ${shown(withParam.issues)}`);
    assert.equal(withParam.ok, false, 'a refused document does not check clean');
  });
}
