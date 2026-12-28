import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CASES, baseProductNames, filesThatRun, isPathLike, tokensOf } from './cases.mjs';

test('#5544.d026b9ab the files that run for each case name no product in their titles, messages, fixture IDs or variables', () => {
  const products = baseProductNames();
  assert.ok(products.length >= 3, `the base's prohibited-driver check lists the product names: ${products.join(', ')}`);
  const productIn = (text) => products.find((name) => text.toLowerCase().includes(name));
  const named = CASES.flatMap((original) => filesThatRun(original).flatMap((path) => {
    const { identifiers, strings } = tokensOf(path);
    return [
      ...identifiers.filter(productIn).map((name) => `${original} runs ${path}, whose identifier ${name} names ${productIn(name)}`),
      ...strings.filter((text) => !isPathLike(text) && productIn(text)).map((text) => `${original} runs ${path}, whose text ${JSON.stringify(text.slice(0, 80))} names ${productIn(text)}`),
    ];
  }));
  assert.deepEqual([...new Set(named)], []);
});
