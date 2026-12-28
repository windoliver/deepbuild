import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brief, buildBinaries, evidenceStore, FILE_MS, fixtureDoc, issuesOf, listed, startHelper, tempDir, world } from './helper.mjs';

const namesItemP = (issue) => [...(issue.ids ?? []), issue.path, issue.what].some((s) => typeof s === 'string' && /(^|[^\w-])p([^\w-]|$)/.test(s));

test('#2061 AC6 a clip channel targeting slot:s at index 1,000,000 of the list, placed with s bound to p, is refused at check with ref_unresolved naming the clip channel and p', { timeout: FILE_MS }, async (t) => {
  buildBinaries(['deep-show']);
  const store = evidenceStore(tempDir('ac6'));
  const helper = await startHelper(world(store.evidence));
  t.after(() => helper.close());
  const shown = await helper.show(fixtureDoc('ac6-clip-slot'));
  const refused = issuesOf(shown).find((i) => i.code === 'ref_unresolved' && String(i.path).startsWith('clips/c/channels/w') && namesItemP(i));
  assert.ok(refused, `helper ${helper.pid}: the check reads ${listed(issuesOf(shown))}${shown.ok ? '' : ` (${brief(shown, 300)})`}, not ref_unresolved at clips/c/channels/w naming p: ${brief(issuesOf(shown), 800)}`);
});
