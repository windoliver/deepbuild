import assert from 'node:assert/strict';
import test from 'node:test';
import { renderCountOverWrites } from './writes.mjs';

test('#1491.f56ad62b 1,000 writes to one bound text in a 443-node panel make one {key, prop, value} op each and enter the script\'s render 0 times, in the app\'s own process', { timeout: 900_000 }, async () => {
  await renderCountOverWrites();
});

test('#1491.f56ad62b a planted runtime that renders the script on every write fails, naming the render count', { timeout: 900_000 }, async () => {
  await assert.rejects(renderCountOverWrites('renders_on_write'), /entered the script's render [1-9]\d* times/);
});
