import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { brief, buildBinaries, evidenceStore, FILE_MS, fixtureDoc, issueAt, issuesOf, listed, startHelper, tempDir, world } from './helper.mjs';

function listLengthAtZero(bin, doc) {
  const run = spawnSync(bin, ['eval'], { input: `${JSON.stringify({ doc, times: [0] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  const box = JSON.parse(run.stdout || 'null')?.frames?.[0]?.items?.p?.params?.box;
  return Array.isArray(box) ? `${box.length.toLocaleString('en-US')} entries` : `no list (${run.stdout.slice(0, 200)})`;
}

test('#2061 AC5 a driver whose target or path var names index 1,000,000 of a 4-element list is refused at check with ref_unresolved naming drivers/d/target or the var, as a channel with that target is', { timeout: FILE_MS }, async () => {
  const [, motion] = buildBinaries(['deep-show', 'deep-motion']);
  const store = evidenceStore(tempDir('ac5'));
  const failures = [];
  for (const [name, path] of [['ac5-channel-target', 'channels/c/target'], ['ac5-driver-target', 'drivers/d/target'], ['ac5-driver-var', 'drivers/d/vars/x']]) {
    const helper = await startHelper(world(store.evidence));
    try {
      const shown = await helper.show(fixtureDoc(name));
      if (!issueAt(shown, 'ref_unresolved', path)) {
        failures.push(`${name}, helper ${helper.pid}: the check reads ${listed(issuesOf(shown))}${shown.ok ? '' : ` (${brief(shown, 300)})`}, not ref_unresolved at ${path}; item p evaluated at t = 0 holds a list of ${listLengthAtZero(motion, fixtureDoc(name))}`);
      }
    } finally {
      helper.close();
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});
