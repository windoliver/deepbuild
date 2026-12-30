import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { checks } from '../../../scripts/lanes.mjs';
import { AGENTS, NEW, cleanup, copiedCorpus, corpus, readCases, widenedFacts } from './plant.mjs';

after(cleanup);

const shown = (value) => JSON.stringify(value);
let wide;
const changed = {};
let clean;
let unclean;
let none;
let unplanted;

before(() => {
  wide = widenedFacts();
  const cleanCorpus = copiedCorpus('clean', true);
  const uncleanCorpus = copiedCorpus('unclean', true);
  const noneCorpus = copiedCorpus('none', false);
  unplanted = [];
  for (const agent of AGENTS) {
    const dir = join(uncleanCorpus, agent, NEW[agent], 'tools');
    const cases = readCases(dir);
    const at = cases.findIndex((one) => one.payload?.hook_event_name === 'Stop' && 'stop_hook_active' in one.payload);
    if (at < 0) {
      unplanted.push(agent);
      continue;
    }
    delete cases[at].payload.stop_hook_active;
    writeFileSync(join(dir, 'events.jsonl'), `${cases.map((one) => JSON.stringify(one)).join('\n')}\n`);
    changed[agent] = `${agent}/${NEW[agent]}/tools/events.jsonl:${at + 1}`;
  }
  clean = corpus('check', '--corpus', cleanCorpus, '--facts', wide);
  unclean = corpus('check', '--corpus', uncleanCorpus, '--facts', wide);
  none = corpus('check', '--corpus', noneCorpus, '--facts', wide);
});

const naming = (run, agent) => run.fails.filter((line) => line.includes(`${agent} ${NEW[agent]}`) || line.includes(`${agent}/${NEW[agent]}`));
const widened = (agent) => JSON.parse(readFileSync(join(wide, `${agent}.facts.json`), 'utf8'));

test('#47.13b96768 a new version whose recorded fixtures replay clean may enter the facts range: the check names no failure for it and replays its sets verified', () => {
  for (const agent of AGENTS) {
    assert.ok(widened(agent).versions.includes(NEW[agent]), `${agent}: the widened facts don't cover ${NEW[agent]}`);
    assert.ok(widened(agent).events?.versions?.[NEW[agent]], `${agent}: the widened facts list no events for ${NEW[agent]}`);
    assert.deepEqual(naming(clean, agent), [], `${agent}: the check fails ${NEW[agent]}, whose recorded set replays clean:\n${naming(clean, agent).join('\n')}`);
    const sessions = clean.sessions(`${agent}/${NEW[agent]}/`);
    assert.ok(sessions.length > 0, `${agent}: the check replayed no set of ${NEW[agent]} (exit ${clean.status}${clean.error ? `, ${clean.error.message}` : ''}):\n${clean.stderr.slice(-2000)}`);
    for (const session of sessions) {
      assert.equal(session.verified, true, `${session.session} replays unverified: ${shown(session.readings)}`);
      assert.equal(session.holds, 'active', `${session.session} keeps its holds ${session.holds}`);
    }
    const off = clean.payloads(`${agent}/${NEW[agent]}/`).filter((line) => line.result !== 'match');
    assert.deepEqual(off, [], `${agent}: payloads of ${NEW[agent]} don't match their expected events: ${shown(off.slice(0, 3))}`);
  }
});

test('#47.13b96768 a new version whose recorded fixtures do not replay clean keeps the facts range from covering it: the check fails, naming the version', () => {
  assert.deepEqual(unplanted, [], `the newest covered version's tools set holds no Stop with stop_hook_active for ${unplanted.join(', ')}`);
  assert.notEqual(unclean.status, 0, `node scripts/corpus.mjs check passed facts covering versions whose sets don't replay clean`);
  for (const agent of AGENTS) {
    const line = unclean.payload(changed[agent]);
    assert.ok(line, `the check printed no line for ${changed[agent]} (exit ${unclean.status}):\n${unclean.stderr.slice(-2000)}`);
    assert.notEqual(line.result, 'match', `${changed[agent]}, a Stop without stop_hook_active, replays as a match`);
    assert.ok(naming(unclean, agent).length > 0, `${agent}: no FAIL line names ${NEW[agent]}, whose set doesn't replay clean:\n${unclean.fails.join('\n')}`);
  }
});

test('#47.e19749bc the preflight\'s corpus check fails a facts range that covers a version with no recorded fixture set, naming the version', () => {
  const lane = checks.find((one) => (one.commands ?? []).some((command) => command.includes('scripts/corpus.mjs') && command.at(-1) === 'check'));
  assert.ok(lane, `scripts/lanes.mjs holds no preflight lane running scripts/corpus.mjs check: ${shown(checks.map((one) => one.name))}`);
  assert.notEqual(none.status, 0, `node scripts/corpus.mjs check passed facts covering versions with no recorded set`);
  for (const agent of AGENTS) {
    assert.ok(naming(none, agent).length > 0, `${agent}: no FAIL line names ${NEW[agent]}, which the facts cover with no recorded set:\n${none.fails.join('\n')}`);
  }
});
