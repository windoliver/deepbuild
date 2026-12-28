import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ID, builtProbe } from '../4393/helpers.mjs';
import { judged, measured } from './timing.mjs';

const TIMEOUT = 6 * 3_600_000;
const SCALAR_SHARE = 1 / 1.8;
const BATCH_SHARE = 1 / 6;

describe(`${ID[2]} compiled bytecode expr speed against the merge base's Box<Node> AST walker, one thread`, () => {
  let baseProbe;
  before(() => { baseProbe = builtProbe('base'); }, { timeout: TIMEOUT });

  test(`${ID[2]} scalar bytecode is at least 1.8x and eval_batch at least 6x faster than the AST walker over 100,000 vertices`, () => {
    const changeProbe = builtProbe('change');
    const reading = measured(['expr', baseProbe, changeProbe]);
    const missed = [
      ...judged('scalar bytecode time ÷ AST walker time', reading.scalar, reading.fingerprint, SCALAR_SHARE),
      ...judged('eval_batch time ÷ AST walker time', reading.batch, reading.fingerprint, BATCH_SHARE),
    ];
    assert.deepEqual(missed, []);
  }, { timeout: TIMEOUT });

  test(`${ID[2]} the merge base's AST walker timed against itself misses the 1.8x and 6x speedups in all five runs`, () => {
    const reading = measured(['expr', baseProbe, baseProbe]);
    console.log(JSON.stringify({ scalar: reading.scalar.runs, batch: reading.batch.runs, idle: reading.scalar.idle }));
    assert.ok(reading.scalar.runs.every((r) => r > SCALAR_SHARE) && reading.batch.runs.every((r) => r > BATCH_SHARE), `the walker against itself reads ${JSON.stringify({ scalar: reading.scalar.runs, batch: reading.batch.runs })}`);
  }, { timeout: TIMEOUT });
});
