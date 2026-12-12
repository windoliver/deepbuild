import assert from 'node:assert/strict';
import test from 'node:test';
import { askProbe, atlasVerdict, buildProbe } from './helpers.mjs';

test('#2141 AC3 M shaped at weight 900 on the variable family is placed wider or narrower through the atlas with its coordinates than with none', () => {
  const built = buildProbe();
  assert.ok(built.binary, built.refused);
  const run = askProbe(built.binary, ['atlas']);
  assert.equal(run.status, 0, `the probe exited ${run.status}:\n${run.stderr}`);
  assert.ok(run.answer?.coords?.length > 0, `BLOCKED: M at weight 900 was shaped with no variation coordinates: ${JSON.stringify(run.answer)}`);
  assert.ok(atlasVerdict(run.answer), `placed with coordinates ${JSON.stringify(run.answer.coords)}: ${JSON.stringify(run.answer.with)}; with none: ${JSON.stringify(run.answer.without)}`);
});

test('#2141 AC3 planted twin: an atlas that rasters every glyph at the default instance is refused', () => {
  const built = buildProbe();
  assert.ok(built.binary, built.refused);
  const run = askProbe(built.binary, ['atlas-planted-no-coords']);
  assert.equal(run.status, 0, `the probe exited ${run.status}:\n${run.stderr}`);
  assert.equal(atlasVerdict(run.answer), false, JSON.stringify(run.answer));
});
