import assert from 'node:assert/strict';
import test from 'node:test';
import { caseOf, counts, findings, ids, naming, problemsOf, record, run, show, sums, world } from './helpers.mjs';

test('#1789.9b12405a with c07 fixture folder removed the runner reports 11 passes and exits 0, and the lane reads BLOCKED naming c07 and its fixture path, planned 12 found 11 run 11 not_found 1; a planted lane that reads the exit code reads PASS', (t) => {
  const w = world(t, { folders: ids(1, 12).filter((id) => id !== 'c07') });
  const judge = (result) => {
    const rec = record(result);
    sums(rec);
    counts(rec, { planned: 12, found: 11, run: 11, skipped: 0, errored: 0, not_run: 0, not_found: 1 });
    assert.equal(rec.verdict, 'BLOCKED', `the lane reads BLOCKED\n${show(result)}`);
    assert.notEqual(result.status, 0, 'a BLOCKED lane does not exit 0');
    const c07 = caseOf(rec, 'c07');
    assert.equal(c07.group, 'not_found');
    assert.equal(c07.verdict, 'BLOCKED');
    assert.ok(naming(c07.reason, 'fixtures/c07'), `c07's reason names its fixture path: ${c07.reason}`);
    for (const id of ids(1, 12).filter((id) => id !== 'c07')) {
      const entry = caseOf(rec, id);
      assert.deepEqual([entry.group, entry.verdict], ['run', 'PASS'], `${id} ran and passed`);
    }
    assert.ok(result.lines.some((line) => line.startsWith('BLOCKED') && naming(line, 'c07') && naming(line, 'fixtures/c07')), `a BLOCKED line names c07 and fixtures/c07\n${show(result)}`);
  };

  const real = run(w);
  const runs = w.runs();
  assert.ok(runs.includes('list') && runs.includes('run') && runs.indexOf('list') < runs.indexOf('run'), `the lane asks its runner to list the cases it finds before it runs them: ${JSON.stringify(runs)}`);
  judge(real);

  const planted = run(w, { planted: 'trusts_exit_code' });
  assert.equal(record(planted).verdict, 'PASS', `the planted lane that reads the runner's exit code reads PASS\n${show(planted)}`);
  assert.ok(problemsOf(judge, planted).length > 0, 'the planted lane fails this test');
});

test('#1789.8692915a with c10 c11 c12 needing audio and a build without it the runner reports 9 cases; the three read BLOCKED naming audio, the 9 keep their results, and the lane reports 9 of 12, never 9 of 9; a planted lane that takes its total from the cases found fails', (t) => {
  const w = world(t, { needs: { c10: ['audio'], c11: ['audio'], c12: ['audio'] }, features: ['video'], plan: { results: { c03: 'fail' } } });
  const judge = (result) => {
    const rec = record(result);
    sums(rec);
    counts(rec, { planned: 12, found: 9, run: 9, skipped: 0, errored: 0, not_run: 0, not_found: 3 });
    assert.deepEqual(rec.features, ['video'], "the build's features are the ones the built tool lists");
    for (const id of ['c10', 'c11', 'c12']) {
      const entry = caseOf(rec, id);
      assert.deepEqual([entry.group, entry.verdict], ['not_found', 'BLOCKED'], `${id} is not_found and BLOCKED`);
      assert.ok(naming(entry.reason, 'audio'), `${id}'s reason names audio: ${entry.reason}`);
    }
    for (const id of ids(1, 9)) {
      const entry = caseOf(rec, id);
      assert.deepEqual([entry.group, entry.verdict], ['run', id === 'c03' ? 'FAIL' : 'PASS'], `${id} keeps its own result`);
    }
    assert.ok(result.lines.some((line) => /(?<!\d)9 of 12(?!\d)/.test(line)), `a line reports 9 of 12\n${show(result)}`);
    assert.ok(!result.lines.some((line) => /(?<!\d)9 of 9(?!\d)/.test(line)), `no line reports 9 of 9\n${show(result)}`);
  };

  const real = run(w);
  const runs = w.runs().filter((line) => line === 'run');
  assert.equal(runs.length, 1, 'the runner ran once');
  judge(real);

  const planted = run(w, { planted: 'total_from_found' });
  assert.equal(record(planted).counts?.planned, 9, `the planted lane takes its total, 9, from the cases found\n${show(planted)}`);
  assert.ok(problemsOf(judge, planted).length > 0, 'the planted lane fails this test');
});

test('#1789.5b41b763 with the fixture root missing the runner finds 0 cases and exits 0, and the lane reads BLOCKED with planned 12 found 0 run 0 not_found 12', (t) => {
  const w = world(t, { folders: [] });
  const rec = record(run(w));
  sums(rec);
  counts(rec, { planned: 12, found: 0, run: 0, skipped: 0, errored: 0, not_run: 0, not_found: 12 });
  assert.equal(rec.verdict, 'BLOCKED');
  for (const id of ids(1, 12)) {
    const entry = caseOf(rec, id);
    assert.equal(entry.verdict, 'BLOCKED');
    assert.ok(naming(entry.reason, `fixtures/${id}`), `${id}'s reason names its fixture path: ${entry.reason}`);
  }
});

test('#1789.5b41b763 a runner whose summary says 12 passed over 11 result rows reads INVALID, naming 12, 11 and the case with no row', (t) => {
  const w = world(t, { plan: { no_row: ['c12'], summary: { passed: 12, failed: 0, skipped: 0 } } });
  const result = run(w);
  const rec = record(result);
  sums(rec);
  counts(rec, { planned: 12, found: 12, run: 11 });
  assert.equal(rec.verdict, 'INVALID', `the lane reads INVALID\n${show(result)}`);
  assert.notEqual(result.status, 0);
  const invalid = findings(rec, 'INVALID');
  assert.ok(invalid.some((entry) => naming(entry.reason, '12') && naming(entry.reason, '11') && naming(entry.reason, 'c12')), `an INVALID finding names the summary's 12, the 11 result rows and c12\n${JSON.stringify(rec.findings)}`);
  assert.notEqual(caseOf(rec, 'c12').group, 'run', 'the case with no result row is not counted as run');
});

test('#1789.0d1adf1a a runner that exits inside c05 after c01 to c04 passed gives run 4, errored 1 and not_run 7: c05 is FAIL and c06 to c12 are BLOCKED naming c05', (t) => {
  const w = world(t, { plan: { exit_in: 'c05' } });
  const result = run(w);
  const rec = record(result);
  sums(rec);
  counts(rec, { planned: 12, found: 12, run: 4, skipped: 0, errored: 1, not_run: 7, not_found: 0 });
  for (const id of ids(1, 4)) assert.deepEqual([caseOf(rec, id).group, caseOf(rec, id).verdict], ['run', 'PASS'], `${id} passed`);
  assert.deepEqual([caseOf(rec, 'c05').group, caseOf(rec, 'c05').verdict], ['errored', 'FAIL'], 'c05 started with no result: FAIL');
  for (const id of ids(6, 12)) {
    const entry = caseOf(rec, id);
    assert.deepEqual([entry.group, entry.verdict], ['not_run', 'BLOCKED'], `${id} was found and never started`);
    assert.ok(naming(entry.reason, 'c05'), `${id}'s reason names c05, the case that stopped the run: ${entry.reason}`);
  }
  assert.equal(rec.verdict, 'FAIL', `the lane reads FAIL\n${show(result)}`);
  assert.notEqual(result.status, 0);
});

test('#1789.0d1adf1a a found case c13 with no row in the list reads INVALID naming c13, until its row is added', (t) => {
  const w = world(t, { folders: ids(1, 13), rows: ids(1, 12) });
  const before = run(w);
  const rec = record(before);
  sums(rec);
  assert.equal(rec.verdict, 'INVALID', `the lane reads INVALID\n${show(before)}`);
  assert.ok(findings(rec, 'INVALID').some((entry) => naming(entry.reason, 'c13')), `an INVALID finding names c13\n${JSON.stringify(rec.findings)}`);

  w.writeList(ids(1, 13));
  const after = run(w);
  const fixed = record(after);
  sums(fixed);
  counts(fixed, { planned: 13, found: 13, run: 13, skipped: 0, errored: 0, not_run: 0, not_found: 0 });
  assert.ok(!(fixed.findings ?? []).some((entry) => naming(entry.reason, 'c13')), `once its row is added nothing names c13\n${JSON.stringify(fixed.findings)}`);
  assert.equal(fixed.verdict, 'PASS', `the lane passes with c13's row\n${show(after)}`);
  assert.equal(after.status, 0);
});
