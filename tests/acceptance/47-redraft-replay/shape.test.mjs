import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { replaySession } from '../../../adapters/index.mjs';
import { AGENTS, CORPUS, FACTS, cleanup, corpus, facts, readCases, scratch, writeSession } from './plant.mjs';

after(cleanup);

const isCall = (one) => one.payload?.hook_event_name === 'PreToolUse' && one.payload?.tool_name === 'Bash' && typeof one.payload?.tool_input?.command === 'string';
const isStop = (one) => one.payload?.hook_event_name === 'Stop' && typeof one.payload?.stop_hook_active === 'boolean';
const shown = (value) => JSON.stringify(value);

const CALL = {
  intact: (payload) => payload,
  renamed: ({ tool_input, ...rest }) => ({ ...rest, tool_args: tool_input }),
  'no-session': ({ session_id, ...rest }) => rest,
  array: (payload) => ({ ...payload, tool_input: { ...payload.tool_input, command: payload.tool_input.command.split(' ') } }),
  'unknown-hook': (payload) => ({ ...payload, hook_event_name: 'PreToolCall' }),
  'extra-field': (payload) => ({ ...payload, corpus_probe_added: 'a field no recorded payload had' }),
  'command-renamed': ({ tool_input: { command, ...input }, ...rest }) => ({ ...rest, tool_input: { ...input, cmd: command } }),
};
const STOP = {
  'stop-intact': (payload) => payload,
  'stop-unflagged': ({ stop_hook_active, ...rest }) => rest,
};

const planted = scratch('shape');
const sets = [];
for (const agent of AGENTS) {
  for (const version of facts(agent).versions) {
    const from = join(CORPUS, agent, version, 'tools');
    const cases = existsSync(join(from, 'events.jsonl')) ? readCases(from) : [];
    const transcriptPath = join(from, 'transcript.jsonl');
    const transcript = existsSync(transcriptPath) ? readFileSync(transcriptPath, 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line)) : [];
    const set = { agent, version, transcript, refs: {}, last: {}, payloads: {} };
    const plant = (variants, at) => {
      if (at < 0) return;
      for (const [name, change] of Object.entries(variants)) {
        const kept = cases.slice(0, at + 1).map((one, index) => (index === at ? { ...one, payload: change(structuredClone(one.payload)) } : one));
        set.refs[name] = writeSession(planted, agent, version, name, kept, from);
        set.last[name] = `${set.refs[name]}/events.jsonl:${kept.length}`;
        set.payloads[name] = kept.map((one) => one.payload);
      }
    };
    plant(CALL, cases.findIndex(isCall));
    plant(STOP, cases.findIndex(isStop));
    sets.push(set);
  }
}
const replayed = corpus('replay', '--corpus', planted, '--facts', FACTS);
const mapped = (set, name) => replaySession({ facts: facts(set.agent), version: set.version, payloads: set.payloads[name], transcript: set.transcript });

function pick(set, name) {
  const where = `${set.agent} ${set.version}`;
  assert.ok(set.refs[name], `${where}: its recorded tools set holds no payload to plant ${name} from`);
  const line = replayed.payload(set.last[name]);
  assert.ok(line, `node scripts/corpus.mjs replay printed no line for ${set.last[name]} (exit ${replayed.status}):\n${replayed.text.slice(-2000)}\n${replayed.stderr.slice(-2000)}`);
  const session = replayed.session(set.refs[name]);
  assert.ok(session, `node scripts/corpus.mjs replay printed no session line for ${set.refs[name]}`);
  return { where, line, session };
}

function flagged(name, field) {
  assert.ok(sets.length >= 2, `the planted corpus holds ${sets.length} covered versions`);
  for (const set of sets) {
    const { where, line, session } = pick(set, name);
    assert.equal(line.verified, false, `${where}: the ${name} PreToolUse replayed verified: ${shown(line)}`);
    assert.equal(line.result, 'unverified', `${where}: the ${name} PreToolUse replayed ${line.result}, not unverified: ${shown(line)}`);
    assert.equal(session.verified, false, `${where}: the session holding the ${name} PreToolUse replayed verified: ${shown(session)}`);
    assert.equal(session.holds, 'watch-only', `${where}: the session holding the ${name} PreToolUse keeps its holds ${session.holds}, not watch-only`);
    assert.ok(session.readings.some((reading) => reading.field === field && reading.version === set.version), `${where}: no reading names ${field} at ${set.version}: ${shown(session.readings)}`);
  }
}

test('#47.1597fbec a changed payload shape fails the adapter replay over the corpus, while the live mapping of it reads it unverified instead of breaking', () => {
  const real = corpus('replay');
  assert.equal(real.status, 0, `node scripts/corpus.mjs replay over the recorded corpus exited ${real.status}${real.error ? ` (${real.error.message})` : ''}:\n${real.fails.join('\n')}\n${real.stderr.slice(-2000)}`);
  assert.equal(real.summary?.verdict, 'PASS', `the recorded corpus replays ${shown(real.summary)}`);
  assert.equal(replayed.status, 1, `node scripts/corpus.mjs replay over payloads whose shape changed exited ${replayed.status}, not 1: ${shown(replayed.summary)}`);
  assert.equal(replayed.summary?.verdict, 'FAIL', `payloads whose shape changed replay ${shown(replayed.summary)}`);
  for (const set of sets) {
    const { where, line, session } = pick(set, 'command-renamed');
    assert.equal(line.result, 'unverified', `${where}: a PreToolUse whose tool_input.command became tool_input.cmd replayed ${line.result}, not unverified: ${shown(line)}`);
    assert.ok(session.readings.some((reading) => reading.field === 'tool_input.command'), `${where}: the replay names no tool_input.command: ${shown(session.readings)}`);
    const live = mapped(set, 'command-renamed');
    assert.equal(live.verified, false, `${where}: the live mapping of the changed payload reads verified`);
    assert.ok(live.payloads.slice(0, -1).every((one) => one.verified), `${where}: the payloads before the changed one read unverified: ${shown(live.readings)}`);
  }
});

test('#47.59eef887 a recorded PreToolUse with tool_input renamed marks the session unverified and its holds watch-only, naming tool_input, for each adapter', () => {
  flagged('renamed', 'tool_input');
});

test('#47.59eef887 a recorded PreToolUse with session_id removed marks the session unverified and its holds watch-only, naming session_id, for each adapter', () => {
  flagged('no-session', 'session_id');
});

test('#47.59eef887 a recorded PreToolUse with tool_input.command turned into an array marks the session unverified and its holds watch-only, naming tool_input.command, for each adapter', () => {
  flagged('array', 'tool_input.command');
});

test('#47.59eef887 a recorded PreToolUse with an unknown hook_event_name marks the session unverified and its holds watch-only, naming hook_event_name, for each adapter', () => {
  flagged('unknown-hook', 'hook_event_name');
});

test('#47.59eef887 a recorded PreToolUse with an added unknown field changes nothing: the same events, verified, holds active', () => {
  for (const set of sets) {
    const intact = pick(set, 'intact');
    const extra = pick(set, 'extra-field');
    assert.equal(intact.line.result, 'match', `${intact.where}: the recorded PreToolUse itself replays ${intact.line.result}: ${shown(intact.line)}`);
    assert.equal(extra.line.result, 'match', `${extra.where}: the PreToolUse with an added field replays ${extra.line.result}, not match: ${shown(extra.line)}`);
    assert.equal(extra.line.verified, true, `${extra.where}: the PreToolUse with an added field replays unverified`);
    assert.equal(extra.session.verified, true, `${extra.where}: the session with an added field replays unverified: ${shown(extra.session)}`);
    assert.equal(extra.session.holds, 'active', `${extra.where}: an added field turns the session's holds ${extra.session.holds}`);
    const events = (name) => mapped(set, name).payloads.at(-1).events.map(({ kind, data }) => ({ kind, data }));
    assert.deepEqual(events('extra-field'), events('intact'), `${extra.where}: an added field changes the mapped events`);
  }
});

test('#47.59eef887 the renamed tool_input maps to no empty command, as an adapter reading fields with defaults would, and fails naming the field', () => {
  for (const set of sets) {
    const where = `${set.agent} ${set.version}`;
    assert.ok(set.payloads.renamed, `${where}: its recorded tools set holds no Bash PreToolUse`);
    const last = mapped(set, 'renamed').payloads.at(-1);
    const empty = last.events.filter((event) => event.data?.command === '');
    assert.deepEqual(empty, [], `${where}: the renamed tool_input maps to an empty command: ${shown(empty)}`);
    assert.equal(last.verified, false, `${where}: the renamed tool_input maps verified`);
    assert.ok(last.readings.some((reading) => reading.field === 'tool_input'), `${where}: the mapping names no tool_input: ${shown(last.readings)}`);
  }
});

test('#47.e19749bc a recorded Stop with stop_hook_active removed, replayed as a live event of a covered version, records the stop unverified with one health reading naming the field', () => {
  for (const set of sets) {
    const intact = pick(set, 'stop-intact');
    const { where, line, session } = pick(set, 'stop-unflagged');
    assert.equal(intact.session.verified, true, `${where}: the recorded Stop's own session replays unverified: ${shown(intact.session)}`);
    assert.equal(line.verified, false, `${where}: the Stop without stop_hook_active replays verified: ${shown(line)}`);
    assert.equal(line.result, 'unverified', `${where}: the Stop without stop_hook_active replays ${line.result}`);
    const seen = new Set(intact.session.readings.map((reading) => `${reading.code}:${reading.field}`));
    const added = session.readings.filter((reading) => !seen.has(`${reading.code}:${reading.field}`));
    assert.equal(added.length, 1, `${where}: removing stop_hook_active adds ${added.length} readings, not one: ${shown(added)}`);
    assert.equal(added[0].field, 'stop_hook_active', `${where}: the one reading names ${added[0].field}`);
    assert.equal(added[0].version, set.version, `${where}: the one reading names version ${added[0].version}`);
    const stops = mapped(set, 'stop-unflagged').payloads.at(-1).events.filter((event) => event.kind === 'agent.stop');
    assert.equal(stops.length, 1, `${where}: the Stop without stop_hook_active records ${stops.length} agent.stop events`);
  }
});
