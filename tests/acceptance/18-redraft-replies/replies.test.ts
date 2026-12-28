import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decisionFieldsOf } from './fields.ts';
import { blocked, isObj, parsed, World, type Hooked } from './world.ts';

let w: World | undefined;
let resumed: Hooked | undefined;
let idleStop: Hooked | undefined;

const watchedBy = (start: Hooked): string | undefined => {
  for (const r of start.runs) {
    const specific = parsed(r.stdout)?.hookSpecificOutput;
    const paths = isObj(specific) && Array.isArray(specific.watchPaths) ? specific.watchPaths : [];
    if (typeof paths[0] === 'string') return paths[0];
  }
  return undefined;
};

beforeAll(async () => {
  const s = await World.open();
  w = s;
  const notes = join(s.repo, 'notes.txt');
  const start = await s.start();
  await s.typed('Check the status, note it in notes.txt, then build the crate.');
  await s.call('Bash', { command: 'git status --short', description: 'Show the working tree status' });
  await s.call('Write', { file_path: notes, content: 'clean\n' }, {
    asks: true,
    during: async () => writeFileSync(notes, 'clean\n'),
    response: { type: 'create', filePath: notes, content: 'clean\n', structuredPatch: [], originalFile: null, userModified: false },
  });
  await s.call('Bash', { command: 'ls build-output', description: 'List the build output' }, { fails: 'Exit code 1\nls: build-output: No such file or directory' });
  await s.call('Bash', { command: 'cargo build', description: 'Build the crate' }, { heavy: true });
  await s.call('mcp__docs__search', { query: 'cargo build profiles' }, {
    during: async () => {
      await s.hook('Elicitation', { mcp_server_name: 'docs', message: 'Which docs space?', mode: 'form', requested_schema: { type: 'object', properties: { space: { type: 'string', title: 'Space' } }, required: ['space'] } });
      await s.hook('Notification', { message: 'Claude Code needs your input', notification_type: 'elicitation_dialog' });
      await s.hook('ElicitationResult', { mcp_server_name: 'docs', mode: 'form', action: 'accept', content: { space: 'build' } });
    },
    response: [{ type: 'text', text: 'No results.' }],
  });
  await s.subagentStopped('No other notes in the repo.');
  await s.hook('TaskCompleted', { task_id: '1', task_subject: 'Note the status', task_description: 'Write the working tree status into notes.txt' });
  await s.hook('FileChanged', { file_path: watchedBy(start) ?? notes, event: 'change' });
  await s.stop('The tree is clean, notes.txt says so, and the crate builds.');
  await s.hook('Notification', { message: 'Claude is waiting for your input', notification_type: 'idle_prompt' });
  await s.typed('Now run the tests.');
  await s.hook('StopFailure', { error: 'rate_limit', error_details: '429 {"type":"error","error":{"type":"rate_limit_error","message":"Rate limited"}}', last_assistant_message: '' });
  await s.end('prompt_input_exit');
  resumed = await s.start('resume');
  await s.typed('What did you change?');
  idleStop = await s.stop('I wrote notes.txt; nothing else changed.');
  await s.end('prompt_input_exit');
  await s.recorded();
  await s.stopHub();
  s.nextSession();
  await s.start();
  await s.typed('Check the status again, then build the crate.');
  await s.call('Bash', { command: 'git status --short', description: 'Show the working tree status' });
  await s.call('Write', { file_path: notes, content: 'clean again\n' }, {
    asks: true,
    during: async () => writeFileSync(notes, 'clean again\n'),
    response: { type: 'update', filePath: notes, content: 'clean again\n', structuredPatch: [], originalFile: 'clean\n', userModified: false },
  });
  await s.call('Bash', { command: 'cargo build', description: 'Build the crate' }, { heavy: true });
  await s.stop('Still clean, and it builds.');
  await s.end('prompt_input_exit');
}, 900_000);

afterAll(async () => {
  await w?.close();
}, 60_000);

const world = (): World => w ?? blocked('the session never ran');

const sent = (event: string, pick: (h: Hooked) => boolean = () => true): Hooked[] => {
  if (!world().installed.has(event)) return [];
  const hooks = world().hooked.filter((h) => h.phase === 'hub' && h.event === event && pick(h));
  if (!hooks.length) blocked(`deep setup installs a DeepBuild entry for ${event}, but the session sent no ${event} this test reads`);
  return hooks;
};

describe('#18.1c162666 every reply DeepBuild gives a watch-only Claude Code session carries no decision field', () => {
  it('#18.1c162666 each SessionStart reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('SessionStart')), 'decision fields in DeepBuild\'s SessionStart replies').toEqual([]);
  });

  it('#18.1c162666 the InstructionsLoaded reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('InstructionsLoaded')), 'decision fields in DeepBuild\'s InstructionsLoaded replies').toEqual([]);
  });

  it('#18.1c162666 each UserPromptSubmit reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('UserPromptSubmit')), 'decision fields in DeepBuild\'s UserPromptSubmit replies').toEqual([]);
  });

  it('#18.1c162666 a PreToolUse reply to a call that runs no heavy command carries no decision field, updatedInput included', () => {
    expect(decisionFieldsOf(sent('PreToolUse', (h) => !h.heavy)), 'decision fields in DeepBuild\'s PreToolUse replies to git status, a Write, ls and an MCP call').toEqual([]);
  });

  it('#18.1c162666 the PreToolUse reply to cargo build may run it under deep lease through updatedInput and carries no other decision field', () => {
    expect(decisionFieldsOf(sent('PreToolUse', (h) => h.heavy)), 'decision fields in DeepBuild\'s PreToolUse reply to cargo build, past a deep lease rewrite').toEqual([]);
  });

  it('#18.1c162666 the PermissionRequest reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('PermissionRequest')), 'decision fields in DeepBuild\'s PermissionRequest reply to the Write').toEqual([]);
  });

  it('#18.1c162666 each PostToolUse reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('PostToolUse')), 'decision fields in DeepBuild\'s PostToolUse replies').toEqual([]);
  });

  it('#18.1c162666 the PostToolUseFailure reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('PostToolUseFailure')), 'decision fields in DeepBuild\'s PostToolUseFailure reply to the failed ls').toEqual([]);
  });

  it('#18.1c162666 each Notification reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('Notification')), 'decision fields in DeepBuild\'s Notification replies').toEqual([]);
  });

  it('#18.1c162666 the Elicitation and ElicitationResult replies carry no decision field', () => {
    expect(decisionFieldsOf([...sent('Elicitation'), ...sent('ElicitationResult')]), 'decision fields in DeepBuild\'s Elicitation and ElicitationResult replies').toEqual([]);
  });

  it('#18.1c162666 the SubagentStop and TaskCompleted replies, where setup installs an entry for them, carry no decision field', () => {
    expect(decisionFieldsOf([...sent('SubagentStop'), ...sent('TaskCompleted')]), 'decision fields in DeepBuild\'s SubagentStop and TaskCompleted replies').toEqual([]);
  });

  it('#18.1c162666 the FileChanged reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('FileChanged')), 'decision fields in DeepBuild\'s FileChanged reply').toEqual([]);
  });

  it('#18.1c162666 each Stop reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('Stop')), 'decision fields in DeepBuild\'s Stop replies').toEqual([]);
  });

  it('#18.1c162666 a resumed session\'s SessionStart and its Stop after a turn with no tool call carry no decision field', () => {
    const paths = [resumed ?? blocked('the session was never resumed'), idleStop ?? blocked('the resumed turn never stopped')];
    expect(decisionFieldsOf(paths), 'decision fields in DeepBuild\'s replies to the resume and to the stop of a turn that did no work').toEqual([]);
  });

  it('#18.1c162666 the StopFailure reply to a rate limit carries no decision field', () => {
    expect(decisionFieldsOf(sent('StopFailure')), 'decision fields in DeepBuild\'s StopFailure reply').toEqual([]);
  });

  it('#18.1c162666 each SessionEnd reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('SessionEnd')), 'decision fields in DeepBuild\'s SessionEnd replies').toEqual([]);
  });

  it('#18.1c162666 with the hub stopped, deep-hook\'s own replies carry no decision field', () => {
    const away = world().hooked.filter((h) => h.phase === 'away');
    const unsent = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'Stop', 'SessionEnd'].filter((event) => !away.some((h) => h.event === event));
    if (unsent.length) blocked(`the session with the hub stopped sent no ${unsent.join(', ')}`);
    expect(decisionFieldsOf(away), 'decision fields in deep-hook\'s replies with the hub stopped').toEqual([]);
  });
});
