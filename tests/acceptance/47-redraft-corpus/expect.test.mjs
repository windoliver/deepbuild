import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { caseOf, copySessions, corpusCli, rewriteCase, scratch, sessions, tagged } from './helpers.mjs';

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

test('#47.fc65f49c every corpus payload is stored with the events it must map to, the documentation or schema they were written from and a review note', () => {
  const bad = [];
  let count = 0;
  for (const session of sessions()) {
    for (const { record, line } of session.cases) {
      count += 1;
      const where = `${session.ref}/events.jsonl:${line}`;
      if (!isObject(record.payload)) bad.push(`${where}: no payload`);
      if (!Array.isArray(record.expect)) { bad.push(`${where}: no stored list of expected events`); continue; }
      for (const event of record.expect) {
        if (!isObject(event) || typeof event.kind !== 'string' || !event.kind || !isObject(event.data)) bad.push(`${where}: an expected event that is not {kind, data}`);
        else if (Object.keys(event).some((key) => key !== 'kind' && key !== 'data')) bad.push(`${where}: an expected event holds fields past kind and data`);
      }
      if (typeof record.source !== 'string' || !record.source.trim()) bad.push(`${where}: no source its expected events were written from`);
      if (typeof record.reviewed !== 'string' || !record.reviewed.trim()) bad.push(`${where}: no review note`);
    }
  }
  assert.ok(count > 0, 'the corpus holds no payload');
  assert.deepEqual(bad, [], bad.slice(0, 40).join('\n'));
});

test('#47.fc65f49c the replay maps every corpus payload and each matches its stored events', () => {
  const all = sessions().flatMap((session) => session.cases.map(({ line }) => `${session.ref}/events.jsonl:${line}`));
  const run = corpusCli('replay');
  assert.ok(run.payloads.length > 0, `the replay printed no payload line:\n${run.stdout.slice(-2000)}${run.stderr.slice(-2000)}`);
  const named = run.payloads.map((one) => one.case);
  const unnamed = all.filter((ref) => !named.some((one) => typeof one === 'string' && one.endsWith(ref)));
  assert.deepEqual(unnamed, [], `the replay left out ${unnamed.length} payloads: ${unnamed.slice(0, 20).join(', ')}`);
  const failed = run.payloads.filter((one) => one.result !== 'match');
  assert.deepEqual(failed.map((one) => `${one.case}: ${one.result} ${JSON.stringify(one.diffs).slice(0, 300)}`), []);
  assert.equal(run.summary?.verdict, 'PASS', `the replay's verdict is ${run.summary?.verdict}`);
  assert.equal(run.status, 0, 'the replay exits non-zero');
});

function patchFixture(t) {
  const [one] = tagged('patch-via-shell', 'codex');
  assert.ok(one, 'the corpus holds no Codex patch through the shell tool to plant on');
  const corpus = copySessions(join(scratch(t), 'corpus'), [one.session.ref]);
  return { one, corpus, file: join(corpus, one.session.ref, 'events.jsonl') };
}

function plantedReplay(t, change) {
  const { one, corpus, file } = patchFixture(t);
  rewriteCase(file, one.line, change);
  const run = corpusCli('replay', '--corpus', corpus);
  const lines = caseOf(run.payloads, one.session.ref, one.line);
  assert.equal(lines.length, 1, `the replay does not name ${one.session.ref}/events.jsonl:${one.line} once`);
  const others = run.payloads.filter((line) => line !== lines[0] && line.result !== 'match');
  assert.deepEqual(others.map((line) => line.case), [], 'a payload that was not planted fails the replay');
  return { run, line: lines[0], where: `${one.session.ref}/events.jsonl:${one.line}` };
}

const names = (line, field) => line.diffs.some((d) => typeof d.path === 'string' && d.path.split('/').includes(field));

test('#47.fc65f49c the replay compares stored and mapped events field by field, both ways', (t) => {
  const { one, corpus } = patchFixture(t);
  const right = corpusCli('replay', '--corpus', corpus);
  assert.equal(caseOf(right.payloads, one.session.ref, one.line)[0]?.result, 'match', 'the patch payload fails the replay before anything is planted');
  assert.equal(right.summary?.verdict, 'PASS', 'the unplanted copy fails the replay');

  const value = plantedReplay(t, (record) => { record.expect[0].data.paths = ['/planted/elsewhere.txt']; });
  assert.notEqual(value.line.result, 'match', `${value.where} passes with a stored path the payload does not name`);
  assert.ok(names(value.line, 'paths') && value.line.diffs.some((d) => JSON.stringify(d.expected ?? null).includes('/planted/elsewhere.txt')), `the replay does not name the changed path: ${JSON.stringify(value.line.diffs)}`);
  assert.equal(value.run.summary?.verdict, 'FAIL');

  const extra = plantedReplay(t, (record) => { delete record.expect[0].data.call; });
  assert.notEqual(extra.line.result, 'match', `${extra.where} passes though the adapter maps a field its stored events lack`);
  assert.ok(names(extra.line, 'call'), `the replay does not name the field the adapter added: ${JSON.stringify(extra.line.diffs)}`);
  assert.equal(extra.run.summary?.verdict, 'FAIL');

  const lacking = plantedReplay(t, (record) => { record.expect[0].data.planted = 'a field no adapter maps'; });
  assert.notEqual(lacking.line.result, 'match', `${lacking.where} passes though its stored events hold a field the adapter does not map`);
  assert.ok(names(lacking.line, 'planted'), `the replay does not name the field the adapter left out: ${JSON.stringify(lacking.line.diffs)}`);
  assert.equal(lacking.run.summary?.verdict, 'FAIL');

  const kind = plantedReplay(t, (record) => { record.expect[0].kind = 'tool.after'; });
  assert.notEqual(kind.line.result, 'match', `${kind.where} passes with another kind stored`);
  assert.equal(kind.run.summary?.verdict, 'FAIL');
});

test('#47.fc65f49c a payload with no expect field fails the replay, and an empty expect is a stored list that passes a hook mapping to none', (t) => {
  const found = sessions().flatMap((session) => session.cases.filter(({ record }) => Array.isArray(record.expect) && record.expect.length === 0).map(({ line }) => ({ session, line })));
  assert.ok(found.length > 0, 'the corpus holds no payload stored with an empty expect');
  const { session, line } = found[0];
  const where = `${session.ref}/events.jsonl:${line}`;

  const right = corpusCli('replay', '--corpus', copySessions(join(scratch(t), 'corpus'), [session.ref]));
  assert.equal(caseOf(right.payloads, session.ref, line)[0]?.result, 'match', `${where}, stored with an empty expect, fails the replay`);
  assert.equal(right.summary?.verdict, 'PASS', `the replay of ${session.ref} fails as recorded`);

  const missingCorpus = copySessions(join(scratch(t), 'corpus'), [session.ref]);
  rewriteCase(join(missingCorpus, session.ref, 'events.jsonl'), line, (record) => { delete record.expect; });
  const missing = corpusCli('replay', '--corpus', missingCorpus);
  assert.notEqual(caseOf(missing.payloads, session.ref, line)[0]?.result ?? 'unnamed', 'match', `${where} passes the replay with no expect field`);
  assert.equal(missing.summary?.verdict, 'FAIL', 'the replay passes a payload with no expect field');
  assert.notEqual(missing.status, 0);

  const mapped = session.cases.find(({ record }) => Array.isArray(record.expect) && record.expect.length > 0);
  assert.ok(mapped, `${session.ref} holds no payload that maps to an event`);
  const emptyCorpus = copySessions(join(scratch(t), 'corpus'), [session.ref]);
  rewriteCase(join(emptyCorpus, session.ref, 'events.jsonl'), mapped.line, (record) => { record.expect = []; });
  const empty = corpusCli('replay', '--corpus', emptyCorpus);
  assert.notEqual(caseOf(empty.payloads, session.ref, mapped.line)[0]?.result, 'match', `${session.ref}/events.jsonl:${mapped.line} passes with an empty expect though it maps to an event`);
  assert.equal(empty.summary?.verdict, 'FAIL');
});
