import assert from 'node:assert/strict';
import test from 'node:test';
import { hostBinary, renderCountOverWrites } from './host-writes.mjs';
import { hostPlanting } from './harness.mjs';

test('#1491.f56ad62b 1,000 writes to one bound text in a 443-node panel send one {key, prop, value} line each and enter the script\'s render 0 times', { timeout: 900_000 }, async () => {
  await renderCountOverWrites(hostBinary());
});

test('#1491.f56ad62b a planted host that renders the script on every write fails, naming the render count', { timeout: 900_000 }, async () => {
  await assert.rejects(renderCountOverWrites(hostPlanting(hostBinary(), 'renders_on_write')), (error) => {
    assert.match(error.message, /entered the script's render [1-9]\d* times/);
    return true;
  });
});
