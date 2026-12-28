import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decisionFieldsOf } from './fields.ts';
import { blocked, isObj, parsed, updatedInputOf, World, type Hooked } from './world.ts';

let w: World | undefined;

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
  await s.hook('FileChanged', { file_path: watchedBy(start) ?? notes, event: 'change' });
  await s.stop('The tree is clean, notes.txt says so, and the crate builds.');
  await s.hook('Notification', { message: 'Claude is waiting for your input', notification_type: 'idle_prompt' });
  await s.typed('Now run the tests.');
  await s.hook('StopFailure', { error: 'rate_limit', error_details: '429 {"type":"error","error":{"type":"rate_limit_error","message":"Rate limited"}}', last_assistant_message: '' });
  await s.end('prompt_input_exit');
  await s.recorded();
}, 600_000);

afterAll(async () => {
  await w?.close();
}, 60_000);

const sent = (event: string, pick: (h: Hooked) => boolean = () => true): Hooked[] => {
  if (!w) blocked('the session never ran');
  const hooks = w.hooked.filter((h) => h.event === event && pick(h));
  if (!hooks.length) blocked(`the session sent no ${event} this test reads`);
  return hooks;
};

describe('#18.1c162666 every reply DeepBuild gives a watch-only Claude Code session carries no decision field', () => {
  it('#18.1c162666 the SessionStart reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('SessionStart')), 'decision fields in DeepBuild\'s SessionStart reply').toEqual([]);
  });

  it('#18.1c162666 the InstructionsLoaded reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('InstructionsLoaded')), 'decision fields in DeepBuild\'s InstructionsLoaded reply').toEqual([]);
  });

  it('#18.1c162666 each UserPromptSubmit reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('UserPromptSubmit')), 'decision fields in DeepBuild\'s UserPromptSubmit replies').toEqual([]);
  });

  it('#18.1c162666 a PreToolUse reply to a call that runs no heavy command carries no decision field, updatedInput included', () => {
    expect(decisionFieldsOf(sent('PreToolUse', (h) => !h.heavy)), 'decision fields in DeepBuild\'s PreToolUse replies to git status, a Write, ls and an MCP call').toEqual([]);
  });

  it('#18.1c162666 the PreToolUse reply to cargo build may run it under deep lease through updatedInput and carries no other decision field', () => {
    const heavy = sent('PreToolUse', (h) => h.heavy);
    expect(decisionFieldsOf(heavy), 'decision fields in DeepBuild\'s PreToolUse reply to cargo build, past its deep lease rewrite').toEqual([]);
    if (!heavy.some((h) => h.runs.some((r) => updatedInputOf(r) !== undefined))) blocked('the PreToolUse reply to cargo build ran nothing under deep lease, so the case the owner\'s note allows never ran');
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

  it('#18.1c162666 the FileChanged reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('FileChanged')), 'decision fields in DeepBuild\'s FileChanged reply').toEqual([]);
  });

  it('#18.1c162666 the Stop reply after a turn that did work carries no decision field', () => {
    expect(decisionFieldsOf(sent('Stop')), 'decision fields in DeepBuild\'s Stop reply').toEqual([]);
  });

  it('#18.1c162666 the StopFailure reply to a rate limit carries no decision field', () => {
    expect(decisionFieldsOf(sent('StopFailure')), 'decision fields in DeepBuild\'s StopFailure reply').toEqual([]);
  });

  it('#18.1c162666 the SessionEnd reply carries no decision field', () => {
    expect(decisionFieldsOf(sent('SessionEnd')), 'decision fields in DeepBuild\'s SessionEnd reply').toEqual([]);
  });
});
