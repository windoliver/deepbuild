import assert from 'node:assert/strict';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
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

const word = (text, name) => new RegExp(`(?:^|[^A-Za-z0-9_.-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^A-Za-z0-9_-])`).test(text);

test('#47.fc36112e the corpus check fails a supported version whose set lost its fixtures of a handled event, naming the version and the event', (t) => {
  const dir = scratch(t);
  const corpus = join(dir, 'corpus');
  cpSync(join(CORPUS, 'codex'), join(corpus, 'codex'), { recursive: true });
  const facts = copyFacts(join(dir, 'facts'), ['codex']);
  const codex = factsFiles(facts).codex;
  const copied = sessions(corpus);
  const choices = Object.entries(codex.events?.versions ?? {}).flatMap(([version, hooks]) => Object.keys(hooks).map((hook) => ({
    version, hook, holders: copied.filter((session) => session.version === version && session.cases.some(({ record }) => record.payload?.hook_event_name === hook)),
  }))).filter(({ holders }) => holders.length > 0).sort((a, b) => a.holders.length - b.holders.length || a.version.localeCompare(b.version) || a.hook.localeCompare(b.hook));
  assert.ok(choices.length > 0, 'no Codex version holds a recorded fixture of an event its facts handle');
  const { version, hook, holders } = choices[0];
  const naming = (run) => run.failLines.filter((text) => word(text, version) && word(text, hook));
  const before = corpusCli('check', '--corpus', corpus, '--facts', facts);
  assert.deepEqual(naming(before), [], `the check failed codex ${version}'s ${hook} before any fixture was taken away:\n${before.stdout.slice(-2000)}`);
  for (const session of holders) {
    const file = join(session.dir, 'events.jsonl');
    writeFileSync(file, readFileSync(file, 'utf8').split('\n').filter((text) => { try { return JSON.parse(text)?.payload?.hook_event_name !== hook; } catch { return true; } }).join('\n'));
  }
  assert.equal(sessions(corpus).some((session) => session.version === version && session.cases.some(({ record }) => record.payload?.hook_event_name === hook)), false, `codex ${version} still holds a ${hook} fixture`);
  const after = corpusCli('check', '--corpus', corpus, '--facts', facts);
  assert.notEqual(after.status, 0, 'the corpus check passed a version with a handled event that has no fixture');
  assert.ok(naming(after).length > 0, `no FAIL line names codex ${version} and ${hook}:\n${after.failLines.join('\n')}`);
});
