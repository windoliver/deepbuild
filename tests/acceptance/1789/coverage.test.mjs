import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO, check, findings, ids, names, naming, problemsOf, record, report, run, show, sums, world } from './helpers.mjs';

const coversEach = (skip = []) => Object.fromEntries(ids(1, 12).filter((id) => !skip.includes(id)).map((id) => [id, [`n${id.slice(1)}`]]));
const looks = (list) => ({ looks: list });

function looksOf(rec) {
  const lane = (rec.lanes ?? []).find((entry) => entry.lane === 'quick');
  assert.ok(lane, `the report holds the quick lane\n${JSON.stringify(rec).slice(0, 3000)}`);
  const entry = (lane.coverage ?? []).find((c) => c.registry === 'looks');
  assert.ok(entry, `the quick lane's report holds the looks registry\n${JSON.stringify(lane).slice(0, 3000)}`);
  return { lane, entry };
}

test('#1789.bce4b444 a stub registry ships n01 to n12 and the list covers 11 of them: the lane reads BLOCKED naming n07 and the report says 11 of 12; a planted lane that takes its names from the list reports 11 of 11', (t) => {
  const w = world(t, { covers: coversEach(['c07']), registries: looks(names(1, 12)) });
  const judge = ([ran, said]) => {
    const rec = record(ran);
    sums(rec);
    assert.equal(rec.verdict, 'BLOCKED', `the lane reads BLOCKED\n${show(ran)}`);
    assert.ok(findings(rec, 'BLOCKED').some((entry) => naming(entry.reason, 'n07')), `a BLOCKED finding names n07\n${JSON.stringify(rec.findings)}`);
    assert.ok(!(rec.findings ?? []).some((entry) => names(1, 12).filter((n) => n !== 'n07').some((n) => naming(entry.reason, n))), 'no other shipped name is reported uncovered');
    const { lane, entry } = looksOf(record(said));
    assert.deepEqual([entry.covered, entry.shipped], [11, 12], `the report's looks coverage is 11 of 12\n${show(said)}`);
    assert.deepEqual((entry.not_covered ?? []).map((n) => n.name), ['n07']);
    assert.deepEqual(lane.counts, { planned: 12, found: 12, run: 12, skipped: 0, errored: 0, not_run: 0, not_found: 0 }, 'the report prints the lane\'s seven counts');
    assert.ok(said.lines.some((line) => /(?<!\d)11 of 12(?!\d)/.test(line) && naming(line, 'looks')), `a report line says looks 11 of 12\n${show(said)}`);
  };
  judge([run(w), report(w)]);

  const planted = [run(w, { planted: 'names_from_list' }), report(w, { planted: 'names_from_list' })];
  assert.ok(planted[1].lines.some((line) => /(?<!\d)11 of 11(?!\d)/.test(line)), `the planted lane reports 11 of 11\n${show(planted[1])}`);
  assert.ok(problemsOf(judge, planted).length > 0, 'the planted lane fails the 11 of 12 line');
});

test('#1789.828fc35e with n05 only case waived the report says 10 of 12 and names n05 with its waiver age; a planted count that treats a waived case as covering says 11 of 12', (t) => {
  const w = world(t, { covers: coversEach(['c07']), registries: looks(names(1, 12)) });
  w.setWaivers([{ case: 'c05', reason: 'stub waiver for the coverage count', since: '2026-12-01T00:00:00Z' }]);
  const judge = (said) => {
    const { entry } = looksOf(record(said));
    assert.deepEqual([entry.covered, entry.shipped], [10, 12], `the report's looks coverage is 10 of 12\n${show(said)}`);
    const n05 = (entry.not_covered ?? []).find((n) => n.name === 'n05');
    assert.ok(n05, `n05 is not covered\n${JSON.stringify(entry)}`);
    assert.equal(n05.waived?.case, 'c05', 'n05 names the waived case c05');
    assert.equal(n05.waived?.age_days, 9, "n05 carries its waiver's age, 9 whole days");
    assert.ok(said.lines.some((line) => /(?<!\d)10 of 12(?!\d)/.test(line) && naming(line, 'looks')), `a report line says looks 10 of 12\n${show(said)}`);
    assert.ok(said.lines.some((line) => naming(line, 'n05') && /(?<!\d)9(?!\d)/.test(line)), `a report line names n05 with its waiver's age, 9\n${show(said)}`);
  };
  const ran = run(w, { waivers: true });
  sums(record(ran));
  judge(report(w));

  run(w, { waivers: true, planted: 'waived_covers' });
  const planted = report(w, { planted: 'waived_covers' });
  assert.ok(planted.lines.some((line) => /(?<!\d)11 of 12(?!\d)/.test(line)), `the planted count says 11 of 12\n${show(planted)}`);
  assert.ok(problemsOf(judge, planted).length > 0, 'the planted count fails the 10 of 12 line');
});

test('#1789.c6ce34d0 a case that covers n13, which the registry does not hold, reads INVALID naming n13; a planted reconcile that drops unknown names passes', (t) => {
  const covers = { ...coversEach(), c12: ['n12', 'n13'] };
  const w = world(t, { covers, registries: looks(names(1, 12)) });
  const judge = (result) => {
    const rec = record(result);
    sums(rec);
    assert.ok(findings(rec, 'INVALID').some((entry) => naming(entry.reason, 'n13')), `an INVALID finding names n13\n${JSON.stringify(rec.findings)}`);
    assert.equal(rec.verdict, 'INVALID', `the lane reads INVALID\n${show(result)}`);
    assert.notEqual(result.status, 0);
  };
  judge(run(w));

  const planted = run(w, { planted: 'drops_unknown_names' });
  assert.equal(record(planted).verdict, 'PASS', `the planted reconcile drops n13 and passes\n${show(planted)}`);
  assert.ok(problemsOf(judge, planted).length > 0, 'the planted reconcile fails this line');
});

test('#1789.96e989d1 a change that adds n14 to the stub registry with no case fails the preflight naming n14 and passes once a case covers it; a planted preflight that reads the registry from a committed file misses n14', async (t) => {
  const w = world(t, { covers: coversEach(), registries: looks(names(1, 12)), committedRegistries: looks(names(1, 12)) });
  const clean = check(w);
  assert.equal(record(clean).verdict, 'PASS', `every shipped name is covered\n${show(clean)}`);
  assert.equal(clean.status, 0);

  w.setTool({ features: [], registries: looks([...names(1, 12), 'n14']) });
  const judge = (result) => {
    const rec = record(result);
    assert.notEqual(result.status, 0, `the preflight check fails\n${show(result)}`);
    assert.ok(findings(rec, 'BLOCKED').some((entry) => naming(entry.reason, 'n14')), `a BLOCKED finding names n14\n${JSON.stringify(rec.findings)}`);
    assert.ok(result.lines.some((line) => /^(BLOCKED|FAIL)\b/.test(line) && naming(line, 'n14')), `a line names n14\n${show(result)}`);
  };
  judge(check(w));

  const planted = check(w, { planted: 'registry_from_file' });
  assert.equal(planted.status, 0, `the planted preflight reads the committed registries.json and misses n14\n${show(planted)}`);
  assert.ok(problemsOf(judge, planted).length > 0, 'the planted preflight fails this line');

  w.covers.c14 = ['n14'];
  w.addFolder('c14');
  w.writeList([...ids(1, 12), 'c14']);
  const covered = check(w);
  assert.equal(record(covered).verdict, 'PASS', `with a case covering n14 the check passes\n${show(covered)}`);
  assert.equal(covered.status, 0);

  const lanes = await import(pathToFileURL(join(REPO, 'scripts', 'lanes.mjs')).href);
  const preflight = (lanes.checks ?? []).filter((lane) => (lane.commands ?? []).some((command) => command.some((part) => String(part).endsWith('scripts/lane-cases.mjs')) && command.includes('check')));
  assert.ok(preflight.length > 0, 'a check of the local preflight (scripts/lanes.mjs checks) runs scripts/lane-cases.mjs check');
});
