import assert from 'node:assert/strict';
import test from 'node:test';
import { filesTagsWithImportsTakes, filesTheProofLists, ISSUES } from './tree.mjs';

test("#6524.4bb961f5 on the repository's own tree the files the before lane lists for #28, #47 and #18 are exactly those for which tagsWithImports returns a tag of that issue", { timeout: 3_000_000 }, (t) => {
  const taken = filesTagsWithImportsTakes();
  const { listed, shown } = filesTheProofLists(t);
  for (const issue of ISSUES) assert.ok(taken.get(issue).size > 0, `tagsWithImports takes no test file for #${issue}`);
  const mismatches = ISSUES.flatMap((issue) => [
    ...[...taken.get(issue)].filter((path) => !listed.get(issue).has(path)).map((path) => `#${issue} missing ${path}`),
    ...[...listed.get(issue)].filter((path) => !taken.get(issue).has(path)).map((path) => `#${issue} extra ${path}`),
  ]);
  assert.deepEqual(mismatches, [], `files the before lane lists otherwise than tagsWithImports takes them\n${ISSUES.filter((issue) => mismatches.some((line) => line.startsWith(`#${issue} `))).map((issue) => shown.get(issue)).join('\n')}`);
});
