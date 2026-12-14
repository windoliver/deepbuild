import assert from 'node:assert/strict';
import test from 'node:test';
import { caseOf, ids, naming, problemsOf, record, run, show, sums, world } from './helpers.mjs';

test('#1789.3ae5ff20 a planted-fault twin that is found and then filtered out of the run leaves its parent INVALID naming the twin; a planted lane that counts a found twin as one that failed passes the parent', (t) => {
  const control = world(t, { twins: { c12: 'c03' }, plan: { results: { c12: 'fail' } } });
  const ran = run(control);
  const ok = record(ran);
  sums(ok);
  assert.deepEqual([caseOf(ok, 'c12').group, caseOf(ok, 'c03').verdict], ['run', 'PASS'], `with its twin run and failing, c03 passes\n${show(ran)}`);
  assert.equal(ok.verdict, 'PASS', `a twin that fails as planted is no fault of the lane\n${show(ran)}`);

  const w = world(t, { twins: { c12: 'c03' }, plan: { filter_out: ['c12'], results: { c12: 'fail' } } });
  const judge = (result) => {
    const rec = record(result);
    sums(rec);
    const twin = caseOf(rec, 'c12');
    assert.notEqual(twin.group, 'run', 'the filtered twin is not in run');
    assert.notEqual(twin.group, 'not_found', 'the twin was found');
    const parent = caseOf(rec, 'c03');
    assert.equal(parent.verdict, 'INVALID', `c03, whose twin never ran, reads INVALID\n${show(result)}`);
    assert.ok(naming(parent.reason, 'c12'), `c03's reason names its twin c12: ${parent.reason}`);
    assert.equal(rec.verdict, 'INVALID', `the lane reads INVALID\n${show(result)}`);
    assert.notEqual(result.status, 0);
  };
  judge(run(w));

  const planted = run(w, { planted: 'twin_found_as_failed' });
  assert.equal(caseOf(record(planted), 'c03').verdict, 'PASS', `the planted lane passes the parent\n${show(planted)}`);
  assert.ok(problemsOf(judge, planted).length > 0, 'the planted lane fails this test');
});

test('#1789.6da7750c at one commit a lane result made with audio in the build does not carry to a build without it: the lane runs again and reads BLOCKED on c10 to c12; a planted carry keyed by the commit alone shows the earlier PASS', (t) => {
  const needs = { c10: ['audio'], c11: ['audio'], c12: ['audio'] };
  const judgeFirst = (result) => {
    const rec = record(result);
    sums(rec);
    assert.equal(rec.verdict, 'PASS', `with audio in the build every case runs and passes\n${show(result)}`);
    assert.deepEqual(rec.features, ['audio']);
  };
  const judgeSecond = (result, runsBefore, runsAfter) => {
    const rec = record(result);
    assert.equal(runsAfter, runsBefore + 1, 'the build without audio is a different key: the lane runs its runner again');
    sums(rec);
    assert.deepEqual(rec.features, [], 'the second build has no audio feature');
    for (const id of ['c10', 'c11', 'c12']) {
      const entry = caseOf(rec, id);
      assert.deepEqual([entry.group, entry.verdict], ['not_found', 'BLOCKED'], `${id} reads BLOCKED in the build without audio`);
      assert.ok(naming(entry.reason, 'audio'), `${id}'s reason names audio: ${entry.reason}`);
    }
    for (const id of ids(1, 9)) assert.equal(caseOf(rec, id).verdict, 'PASS', `${id} passes`);
    assert.equal(rec.verdict, 'BLOCKED', `the lane without audio reads BLOCKED, not the earlier PASS made with audio\n${show(result)}`);
  };

  const w = world(t, { needs, features: ['audio'] });
  judgeFirst(run(w));
  const before = w.runs().filter((line) => line === 'run').length;
  w.setTool({ features: [], registries: {} });
  const second = run(w);
  judgeSecond(second, before, w.runs().filter((line) => line === 'run').length);

  const p = world(t, { needs, features: ['audio'] });
  judgeFirst(run(p, { planted: 'carry_by_commit' }));
  const plantedBefore = p.runs().filter((line) => line === 'run').length;
  p.setTool({ features: [], registries: {} });
  const planted = run(p, { planted: 'carry_by_commit' });
  assert.equal(record(planted).verdict, 'PASS', `the planted carry shows the earlier PASS made with audio\n${show(planted)}`);
  const problems = problemsOf(() => judgeSecond(planted, plantedBefore, p.runs().filter((line) => line === 'run').length), planted);
  assert.ok(problems.length > 0, 'the planted carry fails this test');
});
