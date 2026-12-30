import assert from 'node:assert/strict';
import test from 'node:test';
import { replaySession } from '../../../adapters/index.mjs';
import { events, factsFiles, patchPaths, tagged } from './helpers.mjs';

const facts = factsFiles();
const replayed = ({ session, index }) => replaySession({ facts: facts[session.agent], version: session.version, payloads: session.cases.map(({ record }) => record.payload), transcript: session.transcript }).payloads[index];

const ORIGINS = { 'loop-iteration': 'scheduled', 'subagent-report': 'subagent', 'other-session-message': 'session' };

test('#47.827e6ab1 a /loop iteration, a background subagent report and another session message are recorded Claude Code prompts with their transcripts, and the ask rule maps each to its origin on that data', () => {
  for (const [tag, from] of Object.entries(ORIGINS)) {
    const found = tagged(tag, 'claude-code');
    assert.ok(found.length > 0, `the corpus holds no Claude Code payload tagged ${tag}`);
    for (const one of found) {
      const { payload, expect } = one.record;
      const where = `${one.session.ref}/events.jsonl:${one.line} (${tag})`;
      assert.equal(payload.hook_event_name, 'UserPromptSubmit', `${where} is not a UserPromptSubmit payload`);
      assert.ok(one.session.transcript.length > 0, `${where} has no transcript`);
      assert.ok(one.session.transcript.some((entry) => entry.promptId !== undefined && entry.promptId === payload.prompt_id), `${where}: its transcript holds no entry for prompt ${payload.prompt_id}`);
      assert.ok(Array.isArray(expect), `${where} stores no expected events`);
      const asks = expect.filter((event) => event.kind === 'user.ask');
      assert.equal(asks.length, 1, `${where} stores ${asks.length} user.ask events, not one`);
      assert.equal(asks[0].data.from, from, `${where} is stored as from ${asks[0].data.from}, not ${from}`);
      assert.equal(asks[0].data.session, payload.session_id, `${where}'s stored ask names another session`);
      assert.equal(asks[0].data.text, payload.prompt, `${where}'s stored ask is not the prompt`);
      const got = replayed(one);
      assert.equal(got.verified, true, `${where} replays unverified: ${JSON.stringify(got.readings)}`);
      assert.deepEqual(events(got), expect, `${where} replays to other events than it stores`);
    }
  }
});

const MARKER = /^[ \t]*\*\*\*[ \t]*(?:Add File|Update File|Delete File|Move to)[ \t]*:/m;
const INDENTED = /^[ \t]+\*\*\*[ \t]*(?:Add File|Update File|Delete File|Move to)[ \t]*:/m;

test('#47.827e6ab1 a Codex patch with indented markers and one sent through the shell tool are recorded, and each maps to an edit carrying every path its markers name', () => {
  for (const tag of ['patch-indented-markers', 'patch-via-shell']) {
    const found = tagged(tag, 'codex');
    assert.ok(found.length > 0, `the corpus holds no Codex payload tagged ${tag}`);
    for (const one of found) {
      const { payload, expect } = one.record;
      const where = `${one.session.ref}/events.jsonl:${one.line} (${tag})`;
      const command = payload.tool_input?.command;
      assert.equal(payload.hook_event_name, 'PreToolUse', `${where} is not a PreToolUse payload`);
      assert.equal(typeof command, 'string', `${where} carries no command`);
      assert.match(command, /\bapply_?patch\b/, `${where}'s command runs no patch`);
      assert.match(command, MARKER, `${where}'s command holds no marker line`);
      if (tag === 'patch-indented-markers') assert.match(command, INDENTED, `${where}'s markers are not indented`);
      if (tag === 'patch-via-shell') assert.equal(payload.tool_name, 'Bash', `${where} was not sent through the shell tool`);
      assert.ok(one.session.transcript.length > 0, `${where} has no transcript`);
      const paths = patchPaths(command, payload.cwd);
      assert.ok(paths.length > 0, `${where}'s markers name no path`);
      assert.deepEqual(expect, [{ kind: 'tool.before', data: { ...expect[0]?.data, session: payload.session_id, call: payload.tool_use_id, tool: payload.tool_name, kind: 'edit', paths } }], `${where} is not stored as one edit naming ${JSON.stringify(paths)}`);
      assert.equal(Object.hasOwn(expect[0].data, 'command'), false, `${where} is stored with a command, as a shell call`);
      const got = replayed(one);
      assert.equal(got.verified, true, `${where} replays unverified: ${JSON.stringify(got.readings)}`);
      assert.deepEqual(events(got), expect, `${where} replays to other events than it stores`);
    }
  }
});
