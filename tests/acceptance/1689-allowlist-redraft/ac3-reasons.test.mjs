import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC3, branchList, hubBranches, namedAgents, readAllowlist, reasonNames, reasonOf } from './helpers.mjs';

test(`${AC3} AC3: every branch on an agent's name the lint finds in packages/hub/src has its reason in the allowlist, and the reasons end at those branches`, (t) => {
  const found = hubBranches(t);
  const allowlist = readAllowlist();
  const branches = branchList(found);
  const missing = branches.filter(({ form, key }) => reasonOf(allowlist, form, key) === null).map(({ form, key }) => `${form} ${key}`);
  assert.deepEqual(missing, [], `the allowlist's reasons give no reason for these branches the hub keeps: ${missing.join('; ')}`);
  const held = new Set(branches.map(({ form, key }) => `${form} ${key}`));
  const stale = Object.entries(allowlist.reasons ?? {}).flatMap(([form, keys]) => Object.keys(keys ?? {}).map((key) => `${form} ${key}`)).filter((entry) => !held.has(entry));
  assert.deepEqual(stale, [], `the allowlist gives reasons for branches the hub no longer has: ${stale.join('; ')}`);
});

test(`${AC3} AC3: each kept branch's reason names the adapter whose name the branch compares`, (t) => {
  const allowlist = readAllowlist();
  const wrong = branchList(hubBranches(t)).flatMap(({ form, key }) => {
    const reason = reasonOf(allowlist, form, key);
    const unnamed = namedAgents(key).filter((agent) => reason === null || !reasonNames(reason, agent));
    return unnamed.length ? [`${form} ${key}: ${reason === null ? 'has no reason' : `its reason "${reason}" does not name ${unnamed.join(', ')}`}`] : [];
  });
  assert.deepEqual(wrong, []);
});
