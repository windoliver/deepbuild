import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { assertExit, CHECKOUT, LIST, lint, linesOf, mergeBaseLint, NO_FILES_FIX, sandbox, show, SLOW } from './helpers.mjs';

const LEFT = /^  twins without files: \d+ left, each named in scripts\/twins-without-files\.json$/;
const NO_FILES = /^FAIL twins: (tests\/acceptance\/[^/]+\/twins\/[^/:]+): has no files$/;

function assertSameLines(work, base, label) {
  const at = work.findIndex((line, index) => line !== base[index]);
  assert.ok(at === -1 && work.length === base.length, `${label}: line ${at + 1} differs from the merge base's lint\nwork: ${work[at] ?? '(none)'}\nbase: ${base[at] ?? '(none)'}`);
}

test("#6588.c3c76836 the lint with --listed on this checkout exits 0, prints the merge base lint's lines unchanged and counts the twins without files", SLOW, (t) => {
  const box = sandbox(t);
  const work = lint(box, ['--listed']);
  assertExit(work, 0);
  const counted = linesOf(work).filter((line) => LEFT.test(line));
  assert.equal(counted.length, 1, `no twins without files line\n${show(work)}`);
  const base = mergeBaseLint(box)(['--listed']);
  assert.equal(base.signal, null, show(base));
  assertSameLines(linesOf(work).filter((line) => !LEFT.test(line)), linesOf(base), 'with --listed');
});

test("#6588.c3c76836 the lint on this checkout lists exactly the twins without files the list names, and every other line is the merge base lint's", SLOW, (t) => {
  const box = sandbox(t);
  const work = lint(box);
  assert.equal(work.signal, null, show(work));
  const list = JSON.parse(readFileSync(join(CHECKOUT, LIST), 'utf8'));
  const without = linesOf(work).map((line) => line.match(NO_FILES)?.[1]).filter(Boolean);
  assert.deepEqual(list.filter((folder) => !without.includes(folder)), [], `${LIST} names folders the lint does not list as having no files`);
  assert.deepEqual(without.filter((folder) => !list.includes(folder)), [], `the lint lists twins without files that ${LIST} misses`);
  const base = mergeBaseLint(box)();
  assert.equal(base.signal, null, show(base));
  assertSameLines(linesOf(work).filter((line) => !NO_FILES.test(line) && line !== NO_FILES_FIX), linesOf(base), 'without --listed');
});
