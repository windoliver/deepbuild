import assert from 'node:assert/strict';
import test from 'node:test';
test('words only the title holds', () => {
  console.log('words only the title holds');
  assert.equal(1, 2, 'one is not two');
});
