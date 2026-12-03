import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { checkArguments } from '../src/tools.js';
import { hookLine, mcp, send, withHub } from './hub.js';

type Obj = Record<string, any>;
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim();
const letters = (id: string) => id.replace(/[^0-9A-Za-z]/g, '');

async function opened(root: string, home: string, session: string, work: string): Promise<void> {
  const transcript = join(home, '.claude', 'projects', 'work', `${session}.jsonl`);
  mkdirSync(join(home, '.claude', 'projects', 'work'), { recursive: true });
  writeFileSync(transcript, '');
  for (const event of ['SessionStart', 'UserPromptSubmit']) {
    const payload = { session_id: session, transcript_path: transcript, cwd: work, hook_event_name: event, ...(event === 'UserPromptSubmit' ? { prompt: 'fix it' } : {}) };
    expect(await send(join(root, 'hub.sock'), hookLine(ulid(Date.now()), event, payload, { ppid: process.pid }))).toContain('"ack"');
  }
}

function repo(home: string, name: string, commit: boolean): string {
  const work = join(home, name);
  mkdirSync(join(work, '.deepbuild'), { recursive: true });
  writeFileSync(join(work, '.deepbuild', 'done.yaml'), 'checks:\n  unit: { type: command, run: "true" }\n  lint: { type: command, run: "true" }\n');
  git(work, 'init', '-q');
  if (commit) {
    git(work, 'add', '-A');
    git(work, 'commit', '-qm', 'work');
  }
  return work;
}

const hintOf = (reply: Obj): Obj => JSON.parse(reply.result.content[1]?.text ?? 'null') as Obj;

describe('deep_claim and deep_run take the session\'s own defaults (#4446)', () => {
  it('claims with no arguments on the session\'s task, the next attempt and its worktree\'s HEAD, then runs all in one call', async () => {
    await withHub(async (root, home) => {
      const work = repo(home, 'work', true);
      writeFileSync(join(home, '.claude.json'), JSON.stringify({ projects: { [work]: { hasTrustDialogAccepted: true } } }));
      const session = '6c1d3a2f-8b62-4d4f-8e6f-1a7b9c3d5e21';
      await opened(root, home, session, work);
      const own = mcp(home, work, false);
      await own.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kit', version: '0' } });
      try {
        const first = await own.call('deep_claim', {});
        expect(first.isError, JSON.stringify(first.value)).toBe(false);
        expect(first.value).toMatchObject({ task_ref: `session:${letters(session)}#0`, attempt: 1, commit: git(work, 'rev-parse', 'HEAD'), scope: 'session' });
        const second = await own.call('deep_claim', { predictions: [{ check: 'unit', expects: 'passed' }] });
        expect(second.value).toMatchObject({ task_ref: `session:${letters(session)}#0`, attempt: 2 });
        const ran = await own.call('deep_run', { check: 'all', claim: null });
        expect(ran.isError, JSON.stringify(ran.value)).toBe(false);
        expect(ran.value.claim).toBe(second.value.claim);
        expect(ran.value.results.map((r: Obj) => r.check).sort()).toEqual(['lint', 'unit']);
        expect(ran.value.results.map((r: Obj) => r.outcome)).toEqual(['passed', 'passed']);
        expect(ran.value.verdict).toBe('PASS');
        const listed = await own.call('deep_run', { check: 'unit, lint', claim: null });
        expect(listed.value.results.map((r: Obj) => r.check)).toEqual(['unit', 'lint']);
      } finally {
        own.close();
      }
    });
  }, 120_000);

  it('still holds a commit given to its pattern, and refuses a claim with no commit to bind, naming the call that fixes it', async () => {
    await withHub(async (root, home) => {
      const work = repo(home, 'bare', false);
      const session = '7d2e4b3a-9c73-4e5a-8f7a-2b8cad4e6f32';
      await opened(root, home, session, work);
      const own = mcp(home, work, false);
      await own.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kit', version: '0' } });
      try {
        const short = await own.call('deep_claim', { commit: 'abc1234' });
        expect(short.value).toMatchObject({ code: 'pattern', path: '/params/arguments/commit' });
        const none = await own.request('tools/call', { name: 'deep_claim', arguments: {} });
        expect(none.result.isError).toBe(true);
        expect(JSON.parse(none.result.content[0].text)).toMatchObject({ code: 'not_found', path: '/params/arguments/commit' });
        expect(JSON.parse(none.result.content[0].text).next).toBeUndefined();
        expect(hintOf(none)).toEqual({ next: { tool: 'deep_claim', example_args: { commit: '<the full 40-character SHA>' } } });
        const unclaimed = await own.request('tools/call', { name: 'deep_run', arguments: { check: 'all', claim: null } });
        expect(hintOf(unclaimed)).toEqual({ next: { tool: 'deep_claim', example_args: {} } });
        const misspelt = await own.request('tools/call', { name: 'deep_run', arguments: { check: 'lnit', claim: null } });
        expect(JSON.parse(misspelt.result.content[0].text)).toMatchObject({ code: 'enum' });
        expect(hintOf(misspelt)).toEqual({ next: { tool: 'deep_run', example_args: { check: 'lint', claim: null } } });
        const typed = await own.request('tools/call', { name: 'deep_search', arguments: { query: 7 } });
        expect(hintOf(typed)).toEqual({ next: { code_page: 'deep://codes/type' } });
      } finally {
        own.close();
      }
    });
  }, 120_000);

  it('refuses a tool the hub doesn\'t answer as not_found, naming the nearest tool to call instead', () => {
    let refused: Obj | undefined;
    try { checkArguments('deep_runs', { check: 'unit', claim: null }); } catch (error) { refused = (error as { refusal?: Obj }).refusal; }
    expect(refused).toMatchObject({ code: 'not_found', path: '/params/tool', next: { tool: 'deep_run', example_args: { check: 'unit', claim: null } } });
  });
});
