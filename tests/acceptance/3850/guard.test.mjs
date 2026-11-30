import test from 'node:test';
import assert from 'node:assert/strict';
import { hardware } from './authenticator.mjs';
import { FIRST, LIST, MERGE, SECOND, approvedAnswers, commit, fails, guard, link, note, refuses, relist, repository, reviewed, skip } from './fixtures.mjs';

const ITEMS = ['benchmarks/budgets.json', 'benchmarks/budgets.json › hub-start peakBytes', FIRST, 'any item at all'];

test('#3850.734944bb with only the line merge on the list at the merge base, a skipped tagged test with no tag passes the guard, and a PASS guard line names its file and ends for review at merge and the commit', (t) => {
  const w = repository(t, MERGE);
  skip(w, FIRST);
  const edit = commit(w, 'Skip the first test');
  reviewed(guard(t, w, 'a merge list, a skipped test, no tag'), 'the person who merges approves', FIRST, edit);
});

test('#3850.734944bb each guarded edit of a change is printed for review with its own commit', (t) => {
  const w = repository(t, MERGE);
  skip(w, FIRST);
  const first = commit(w, 'Skip the first test');
  skip(w, SECOND);
  const second = commit(w, 'Skip the second test');
  const r = guard(t, w, 'a merge list, two skipped tests in two commits, no tag');
  reviewed(r, 'the first edit is listed with its commit', FIRST, first);
  reviewed(r, 'the second edit is listed with its commit', SECOND, second);
});

test('#3850.3fe661fe with that list at the merge base, a tagged test file replaced by a symbolic link still prints FAIL guard and exits 1', (t) => {
  const w = repository(t, MERGE);
  link(w, FIRST);
  refuses(guard(t, w, 'a merge list, a tagged test replaced by a link'), 'a merge approves no edit refused even as an approved proposal', FIRST);
});

test('#3850.157e48c4 with a list of keys at the merge base, a change that replaces the list with the line merge and carries no signed tag fails naming the list, and its skip of a tagged test fails too', (t) => {
  const person = hardware('person');
  const w = repository(t, person.line);
  relist(w, MERGE);
  commit(w, 'Replace the approvers list with the line merge');
  skip(w, FIRST);
  commit(w, 'Skip the first test');
  fails(guard(t, w, 'keys at the merge base, the change makes the list merge, then skips a test'), 'the base list decides, never the change\'s own', LIST, FIRST);
});

test('#3850.157e48c4 the same replacement and skip in one commit fail the same way', (t) => {
  const person = hardware('person');
  const w = repository(t, person.line);
  relist(w, MERGE);
  skip(w, FIRST);
  commit(w, 'Replace the approvers list with the line merge and skip the first test');
  fails(guard(t, w, 'keys at the merge base, one commit makes the list merge and skips a test'), 'the base list decides, never the change\'s own', LIST, FIRST);
});

test('#3850.ef618a4c the line merge beside a key line at the merge base is no merge list: the guard fails naming the list, and a skipped tagged test is approved by nothing', (t) => {
  const person = hardware('person');
  for (const [order, list] of [['merge, then a key', MERGE + person.line], ['a key, then merge', person.line + MERGE]]) {
    const w = repository(t, list);
    skip(w, FIRST);
    commit(w, 'Skip the first test');
    fails(guard(t, w, `${order}: a skipped test, no tag`), `${order}: no merge list, so it approves nothing by merge`, LIST, FIRST);
  }
});

test('#3850.ef618a4c the line merge beside a key line at the merge base fails the guard naming the list, whatever the change holds', (t) => {
  const person = hardware('person');
  const w = repository(t, MERGE + person.line);
  note(w);
  commit(w, 'Ordinary work');
  fails(guard(t, w, 'merge beside a key, an unguarded change'), 'the list itself is refused', LIST);
});

test('#3850.44e03343 with that list at the merge base, approvedItems answers true to includes for any item', (t) => {
  const w = repository(t, MERGE);
  note(w);
  const head = commit(w, 'Ordinary work');
  assert.deepEqual(approvedAnswers(t, w, 'a merge list, no tag', head, ITEMS), ITEMS.map(() => true), 'a merge list approves every item, so a raised budget ceiling needs no tag');
});

test('#3850.44e03343 with a list of keys at the merge base and no tag, approvedItems answers false', (t) => {
  const person = hardware('person');
  const keys = repository(t, person.line);
  note(keys);
  const plain = commit(keys, 'Ordinary work');
  const swapped = repository(t, person.line);
  relist(swapped, MERGE);
  const own = commit(swapped, 'Replace the approvers list with the line merge');
  assert.deepEqual(approvedAnswers(t, keys, 'keys, no tag', plain, ITEMS), ITEMS.map(() => false), 'a list of keys and no tag approves no item');
  assert.deepEqual(approvedAnswers(t, swapped, 'keys at the merge base, merge in the change, no tag', own, ITEMS), ITEMS.map(() => false), 'the list at the merge base is one of keys, whatever the change holds');
});
