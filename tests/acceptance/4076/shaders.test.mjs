import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CHECKOUT, CRITERIA, DIST, HOUR, linesStarting, node, plantTree } from './helpers.mjs';

test(`${CRITERIA.shaders} in a copy of the checkout whose sets are laid from git, player-shaders passes, and with one shader the full set was built from edited it fails each set built from that shader, naming the set and the shader`, { timeout: HOUR }, () => {
  const root = plantTree('shaders');
  const clean = node(CHECKOUT, ['scripts/player-shaders.mjs', '--root', root]);
  assert.equal(clean.status, 0, `the planted copy of the checkout: player-shaders exits 0\n${clean.shown}`);
  assert.ok(linesStarting(clean.stdout, 'PASS player-shaders:').length > 0, `the planted copy of the checkout: a PASS player-shaders line\n${clean.shown}`);

  const record = JSON.parse(readFileSync(join(root, DIST, 'shaders.json'), 'utf8'));
  const shader = record.full?.[0];
  assert.ok(shader, `${DIST}/shaders.json records a shader the full set was built from`);
  const built = Object.keys(record).filter((set) => record[set].includes(shader)).sort();
  appendFileSync(join(root, shader), '\nfn planted_4076() -> f32 { return 4076.0; }\n');

  const stale = node(CHECKOUT, ['scripts/player-shaders.mjs', '--root', root]);
  const findings = linesStarting(stale.stdout, 'FAIL player-shaders:');
  assert.equal(stale.status, 1, `with ${shader} edited: player-shaders exits 1\n${stale.shown}`);
  assert.deepEqual(linesStarting(stale.stdout, 'PASS player-shaders:'), [], `with ${shader} edited: no PASS player-shaders line\n${stale.shown}`);
  for (const set of built) {
    const line = `FAIL player-shaders: ${DIST}/${set}/player_bg.wasm was built with ${shader} as an older text than the checkout's`;
    assert.ok(findings.includes(line), `with ${shader} edited: the line ${line}\n${stale.shown}`);
  }
  assert.equal(findings.length, built.length, `with ${shader} edited: one FAIL line for each of ${built.join(', ')} and none other\n${stale.shown}`);
});
