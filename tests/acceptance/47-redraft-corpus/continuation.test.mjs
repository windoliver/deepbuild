import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { replaySession } from '../../../adapters/index.mjs';
import { caseOf, copyFacts, copySessions, corpusCli, events, factsFiles, scratch, tagged } from './helpers.mjs';

const facts = factsFiles();
const replayed = ({ session, index }) => replaySession({ facts: facts[session.agent], version: session.version, payloads: session.cases.map(({ record }) => record.payload), transcript: session.transcript }).payloads[index];
const GOAL = '<codex_internal_context source="goal">';

function continuation(one, where) {
  const { payload, expect } = one.record;
  assert.ok(one.session.transcript.length > 0, `${where} has no transcript`);
  assert.ok(Array.isArray(expect), `${where} stores no expected events`);
  const asks = expect.filter((event) => event.kind === 'user.ask');
  assert.equal(asks.length, 1, `${where} stores ${asks.length} user.ask events, not one`);
  assert.equal(asks[0].data.from, 'continuation', `${where} is stored as from ${asks[0].data.from}, not continuation`);
  assert.equal(asks[0].data.session, payload.session_id, `${where}'s stored ask names another session`);
  const got = replayed(one);
  assert.equal(got.verified, true, `${where} replays unverified: ${JSON.stringify(got.readings)}`);
  assert.deepEqual(events(got), expect, `${where} replays to other events than it stores`);
  assert.equal(events(got).some((event) => event.kind === 'user.ask' && event.data.from === 'person'), false, `${where} opens an ask from the person`);
  return asks[0];
}

test('#47.c249bd52 the Claude desktop app resume prompt is a recorded UserPromptSubmit with its transcript, stored and replayed as a user.ask from continuation', () => {
  const found = tagged('desktop-resume-prompt', 'claude-code');
  assert.ok(found.length > 0, 'the corpus holds no Claude desktop resume prompt');
  for (const one of found) {
    const where = `${one.session.ref}/events.jsonl:${one.line}`;
    assert.equal(one.session.meta.surface, 'desktop', `${where} was not recorded in the desktop app`);
    assert.equal(one.record.payload.hook_event_name, 'UserPromptSubmit', `${where} is not the prompt payload that opens its turn`);
    assert.ok(String(one.record.payload.prompt).startsWith('The app was quit while you were working.'), `${where} is not the app's resume prompt`);
    const ask = continuation(one, where);
    assert.equal(ask.data.text, one.record.payload.prompt, `${where}'s stored ask is not the prompt`);
  }
});

test('#47.c249bd52 a Codex heartbeat is a recorded UserPromptSubmit with its transcript, stored and replayed as a user.ask from continuation', () => {
  const found = tagged('heartbeat', 'codex');
  assert.ok(found.length > 0, 'the corpus holds no Codex heartbeat');
  for (const one of found) {
    const where = `${one.session.ref}/events.jsonl:${one.line}`;
    assert.equal(one.record.payload.hook_event_name, 'UserPromptSubmit', `${where} is not the prompt payload that opens its turn`);
    assert.ok(String(one.record.payload.prompt).startsWith('<heartbeat>'), `${where} is not a heartbeat prompt`);
    const ask = continuation(one, where);
    assert.equal(ask.data.text, one.record.payload.prompt, `${where}'s stored ask is not the prompt`);
  }
});

test('#47.c249bd52 a Codex goal continuation is recorded as the first hook of its turn, which fires no prompt hook, with its rollout, stored and replayed as a user.ask from continuation for that turn', () => {
  const found = tagged('goal-continuation', 'codex');
  assert.ok(found.length > 0, 'the corpus holds no Codex goal continuation');
  for (const one of found) {
    const { payload } = one.record;
    const where = `${one.session.ref}/events.jsonl:${one.line}`;
    assert.notEqual(payload.hook_event_name, 'UserPromptSubmit', `${where} is a prompt payload, which Codex does not fire for a goal's continuation`);
    assert.equal(typeof payload.turn_id, 'string', `${where} names no turn`);
    const first = one.session.cases.findIndex(({ record }) => record.payload?.turn_id === payload.turn_id);
    assert.equal(first, one.index, `${where} is not the first hook of turn ${payload.turn_id}`);
    assert.equal(one.session.cases.some(({ record }) => record.payload?.turn_id === payload.turn_id && record.payload?.hook_event_name === 'UserPromptSubmit'), false, `${where}'s turn has a prompt hook`);
    const at = one.session.transcript.findIndex((entry) => entry.type === 'turn_context' && entry.payload?.turn_id === payload.turn_id);
    assert.ok(at >= 0, `${where}'s rollout holds no turn_context for turn ${payload.turn_id}`);
    const opening = one.session.transcript.slice(at + 1).find((entry) => entry.payload?.role === 'user');
    assert.ok(JSON.stringify(opening ?? null).includes(JSON.stringify(GOAL).slice(1, -1)), `${where}'s turn does not open with the goal's internal context in its rollout`);
    const ask = continuation(one, where);
    assert.equal(one.record.expect[0].kind, 'user.ask', `${where}'s stored events do not open with the turn's user.ask`);
    assert.equal(ask.data.turn, payload.turn_id, `${where}'s stored ask names another turn`);
  }
});

function promptRules(file, agent) {
  const rules = file?.mapping?.UserPromptSubmit?.origin?.rules;
  assert.ok(Array.isArray(rules), `the ${agent} facts hold no mapping.UserPromptSubmit.origin.rules to plant person in`);
  return rules;
}

function toPerson(rules, holds) {
  let edits = 0;
  for (const rule of rules) if (rule && typeof rule === 'object' && holds(rule) && rule.from === 'continuation') { rule.from = 'person'; edits += 1; }
  return edits;
}

const PLANTS = {
  'desktop-resume-prompt': ['claude-code', (file) => toPerson(promptRules(file, 'claude-code'), (rule) => typeof rule.prompt === 'string' && rule.prompt.startsWith('The app was quit while you were working.'))],
  heartbeat: ['codex', (file) => toPerson(promptRules(file, 'codex'), (rule) => typeof rule.prompt === 'string' && rule.prompt.startsWith('<heartbeat>'))],
  'goal-continuation': ['codex', (file) => {
    const values = file?.turnWithoutPrompt?.values;
    assert.ok(values && typeof values === 'object', 'the codex facts hold no turnWithoutPrompt.values to plant person in');
    let edits = 0;
    for (const key of Object.keys(values)) if (key.includes('<codex_internal_context source="goal">') && values[key] === 'continuation') { values[key] = 'person'; edits += 1; }
    return edits;
  }],
};

test('#47.c249bd52 an adapter that maps a goal continuation, a heartbeat or the desktop resume prompt to person fails the replay, naming the payload', (t) => {
  for (const [tag, [agent, change]] of Object.entries(PLANTS)) {
    let edits = 0;
    const plant = (name, file) => { if (name === agent) edits += change(file); };
    const dir = scratch(t);
    const found = tagged(tag, agent);
    assert.ok(found.length > 0, `the corpus holds no ${agent} payload tagged ${tag}`);
    const corpus = copySessions(join(dir, 'corpus'), [...new Set(found.map(({ session }) => session.ref))]);
    const right = corpusCli('replay', '--corpus', corpus, '--facts', copyFacts(join(dir, 'right'), [agent]));
    for (const one of found) {
      const lines = caseOf(right.payloads, one.session.ref, one.line);
      assert.equal(lines.length, 1, `the replay names ${one.session.ref}/events.jsonl:${one.line} ${lines.length} times`);
      assert.equal(lines[0].result, 'match', `${one.session.ref}/events.jsonl:${one.line} fails the replay on the adapter as it is`);
    }
    const wrongFacts = copyFacts(join(dir, 'wrong'), [agent], plant);
    assert.ok(edits > 0, `planting person for ${tag} changed nothing in the ${agent} facts`);
    const wrong = corpusCli('replay', '--corpus', corpus, '--facts', wrongFacts);
    assert.notEqual(wrong.status, 0, `the replay passed an adapter that maps ${tag} to person`);
    assert.equal(wrong.summary?.verdict, 'FAIL', `the replay's verdict is ${wrong.summary?.verdict} for an adapter that maps ${tag} to person`);
    for (const one of found) {
      const lines = caseOf(wrong.payloads, one.session.ref, one.line);
      assert.equal(lines.length, 1, `the failing replay does not name ${one.session.ref}/events.jsonl:${one.line}`);
      assert.notEqual(lines[0].result, 'match', `${one.session.ref}/events.jsonl:${one.line} passes though its adapter maps it to person`);
      assert.ok(lines[0].diffs.some((d) => d.path.split('/').includes('from') && d.expected === 'continuation' && d.actual === 'person'), `the replay does not name the from field of ${one.session.ref}/events.jsonl:${one.line}: ${JSON.stringify(lines[0].diffs)}`);
    }
  }
});
