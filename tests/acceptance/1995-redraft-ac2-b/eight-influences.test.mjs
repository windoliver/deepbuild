import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { probeEntryOf, removeScratchFolders } from './probe.mjs';
import { skinnedTriangleGlb } from './skinned.mjs';

after(removeScratchFolders);

test('AC2 #1995.2ab6313b a skinned triangle with 8 influences a vertex in JOINTS_1 and WEIGHTS_1 is refused by the probe, naming the attribute and the count 8', { timeout: 120 * 60_000 }, () => {
  const entry = probeEntryOf(skinnedTriangleGlb(8), 'eight-influences.glb');
  const shown = JSON.stringify(entry).slice(0, 2000);
  assert.ok(typeof entry.code === 'string' && entry.code !== '', `the probe admitted the file with 8 influences a vertex instead of refusing it: ${shown}`);
  assert.ok(Array.isArray(entry.errors) && entry.errors.length > 0, `the refusal lists no error: ${shown}`);
  const said = [entry.path, entry.what, ...entry.errors].map(String).join(' | ');
  assert.match(said, /\b(?:JOINTS_1|WEIGHTS_1)\b/, `the refusal doesn't name JOINTS_1 or WEIGHTS_1: ${shown}`);
  assert.match(said, /(?<![0-9.])8(?![0-9.])/, `the refusal doesn't name the count 8: ${shown}`);
});
