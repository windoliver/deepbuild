import assert from 'node:assert/strict';
import test from 'node:test';
import { GOLDEN, goldenDecodes, harness, readText, ROOT, runHarness, tidy } from './helpers.mjs';

test('#1997.ef6987a4 every sRGB decode in deep-gpu-layer golden.rs returns the core srgb_decode value for all 256 codes, bit for bit after rounding to its own return type', () => {
  const found = goldenDecodes(readText(ROOT, GOLDEN));
  if (!found.decodes.length) assert.fail(`BLOCKED: ${GOLDEN} holds no per-channel decode of a pixel (a .map(|c| … p[c] …)) to compare with the core`);
  const run = runHarness(harness(found));
  if (run.status !== 0) assert.fail(`BLOCKED: the decode copied from ${GOLDEN} did not build or run beside deep-canvas (exit ${run.status})\n${tidy(run.stderr).slice(-4000)}`);
  const rows = [...run.stdout.matchAll(/^decode (\d+) code (\d+) same (true|false) value (\S+) core (\S+)$/gm)];
  assert.equal(rows.length, 256 * found.decodes.length, `the harness printed ${rows.length} rows for ${found.decodes.length} decodes\n${tidy(run.stdout).slice(0, 2000)}`);
  const differ = rows.filter((row) => row[3] === 'false');
  const named = differ.map(([, index, code, , value, core]) => `${found.decodes[index].within.join(' and ')} (${found.decodes[index].expr}) differs from deep_canvas::color::srgb_decode at code ${code}: ${value}, the core's ${core}`);
  if (named.length) assert.fail(`${differ.length} of ${rows.length} decoded codes in ${GOLDEN} differ from the core; first: ${named[0]}\n${named.slice(1, 20).join('\n')}`);
});
