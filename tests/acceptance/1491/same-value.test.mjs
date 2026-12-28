import assert from 'node:assert/strict';
import test from 'node:test';
import { hostBinary, sameValueWrite } from './host-writes.mjs';
import { hostPlanting } from './harness.mjs';

test('#1491.c612e22c a write of the value a bound text already shows sends 0 lines and draws 0 frames', { timeout: 300_000 }, async () => {
  await sameValueWrite(hostBinary());
});

test('#1491.c612e22c a planted signal that sends every write fails, naming the key', { timeout: 300_000 }, async () => {
  await assert.rejects(sameValueWrite(hostPlanting(hostBinary(), 'sends_every_write')), (error) => {
    assert.match(error.message, /a write of the value text (?!\(no key\))\S+ already shows sent [1-9]\d* lines/);
    return true;
  });
});
