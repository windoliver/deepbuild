import assert from 'node:assert/strict';
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CORPUS, corpusCli, copyFacts, factsFiles, scratch, sessions } from './helpers.mjs';

test('#47.fc36112e every event an adapter handles has at least one recorded fixture in each supported version of its agent', () => {
  const all = sessions();
  const missing = [];
  let checked = 0;
  for (const [agent, facts] of Object.entries(factsFiles())) {
    if (!facts.events?.versions) continue;
    const versions = [...new Set([...(facts.versions ?? []), ...Object.keys(facts.events.versions)])];
    assert.ok(versions.length > 0, `${agent}'s facts list hook events but support no version`);
    for (const version of versions) {
      const handled = Object.keys(facts.events.versions[version] ?? {});
      if (!handled.length) missing.push(`${agent} ${version}: the facts support it but list no event the adapter handles`);
      const set = all.filter((session) => session.agent === agent && session.version === version);
      if (!set.length) { missing.push(`${agent} ${version}: no recorded set`); continue; }
      const recorded = new Set(set.flatMap((session) => session.cases.map(({ record }) => record.payload?.hook_event_name)));
      for (const hook of handled) {
        checked += 1;
        if (!recorded.has(hook)) missing.push(`${agent} ${version}: no recorded ${hook} payload`);
      }
    }
  }
  assert.ok(checked > 0, 'no facts file lists the events its adapter handles');
  assert.deepEqual(missing, [], `events with no fixture:\n${missing.join('\n')}`);
});

test('#47.fc36112e the corpus check fails a supported version whose set lost its only fixture of a handled event, naming the version and the event', (t) => {
  const dir = scratch(t);
  const corpus = join(dir, 'corpus');
  cpSync(join(CORPUS, 'codex'), join(corpus, 'codex'), { recursive: true });
  const facts = copyFacts(join(dir, 'facts'), ['codex']);
  const holders = sessions(corpus).filter((session) => session.version === '0.160.0' && session.cases.some(({ record }) => record.payload?.hook_event_name === 'Interrupt'));
  assert.ok(holders.length > 0, 'codex 0.160.0 holds no recorded Interrupt to take away');
  assert.ok(Object.hasOwn(factsFiles(facts).codex.events.versions['0.160.0'], 'Interrupt'), 'codex 0.160.0 no longer lists Interrupt as handled');
  const naming = (run) => run.failLines.filter((text) => text.includes('0.160.0') && text.includes('Interrupt'));
  const before = corpusCli('check', '--corpus', corpus, '--facts', facts);
  assert.deepEqual(naming(before), [], `the check failed codex 0.160.0's Interrupt before any fixture was taken away:\n${before.stdout.slice(-2000)}`);
  for (const session of holders) rmSync(session.dir, { recursive: true, force: true });
  const after = corpusCli('check', '--corpus', corpus, '--facts', facts);
  assert.notEqual(after.status, 0, 'the corpus check passed a version with a handled event that has no fixture');
  assert.ok(naming(after).length > 0, `no FAIL line names codex 0.160.0 and Interrupt:\n${after.failLines.join('\n')}`);
});
