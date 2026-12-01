import assert from 'node:assert/strict';
import test from 'node:test';
import { staleProblems } from './judge.mjs';
import { binaries, drive, stalePanel } from './stale.mjs';

const TAG = '#358.155a7e2a';
const TEN_MINUTES = 600_000;
const show = (problems) => `\n${problems.map((each) => each.text).join('\n')}`;

test(`${TAG} a test panel whose fifth update throws keeps showing its fourth tree marked stale, and the error reaches its author's page once`, { timeout: TEN_MINUTES }, async () => {
  const bins = binaries();
  const want = stalePanel();
  const seen = await drive(bins, want);
  assert.equal(seen.ready?.planted ?? null, null, `panel ${want.id}: the check runs a planted host: ${JSON.stringify(seen.ready)}`);
  const problems = staleProblems(want, seen);
  assert.deepEqual(problems.map((each) => each.text), [], `${show(problems)}\n${seen.stderr.slice(-1500)}`);
});

for (const [planted, kind, what] of [
  ['blanks_on_error', 'blank', 'blanks the panel when an update throws'],
  ['drops_stale_mark', 'unmarked', 'keeps the last good tree but drops its stale mark'],
]) {
  test(`${TAG} wrong program: a host that ${what} fails, naming the panel`, { timeout: TEN_MINUTES }, async () => {
    const bins = binaries();
    const want = stalePanel();
    const seen = await drive(bins, want, { planted });
    assert.equal(seen.ready?.planted, planted, `panel ${want.id}: the check didn't run the planted host ${planted}: it said ${JSON.stringify(seen.ready)}\n${seen.stderr.slice(-1500)}`);
    const problems = staleProblems(want, seen);
    const ran = problems.filter((each) => each.kind === 'ran');
    assert.deepEqual(ran.map((each) => each.text), [], `the planted host ${planted} didn't get as far as its fifth update, so it shows nothing:${show(ran)}`);
    assert.ok(problems.some((each) => each.kind === kind), `the planted host ${planted} passes the judge:${show(problems)}`);
    for (const each of problems) assert.ok(each.text.includes(want.id), `a failure doesn't name the panel ${want.id}: ${each.text}`);
    if (kind === 'unmarked') assert.deepEqual(problems.filter((each) => each.kind === 'blank').map((each) => each.text), [], `the planted host ${planted} blanked the panel too, so it isn't the host that only drops the mark:${show(problems)}`);
  });
}
