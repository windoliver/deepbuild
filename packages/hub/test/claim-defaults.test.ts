import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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

const hintOf = (reply: Obj): Obj => {
  const [, block, ...rest] = reply.result.content as Obj[];
  expect(rest).toEqual([]);
  expect(block).toMatchObject({ type: 'resource', resource: { uri: 'deep://next', mimeType: 'application/json' } });
  return JSON.parse(block!.resource.text) as Obj;
};

describe('deep_claim and deep_run take the session\'s own defaults (#4446)', () => {
  it('claims with no arguments on the session\'s task, the next attempt and its worktree\'s HEAD, then runs all in one call, never PASS on checks that counted nothing', async () => {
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
        expect(ran.value.results.map((r: Obj) => r.outcome), 'a check that counts no tests is uncounted').toEqual(['uncounted', 'uncounted']);
        expect(ran.value.verdict, 'checks that counted nothing never make the batch PASS').toBe('INCONCLUSIVE');
        const listed = await own.call('deep_run', { check: 'unit, lint', claim: null });
        expect(listed.value.results.map((r: Obj) => r.check)).toEqual(['unit', 'lint']);
        const fifth = await own.call('deep_claim', { attempt: 5 });
        expect(fifth.value).toMatchObject({ attempt: 5 });
        const after = await own.call('deep_claim', {});
        expect(after.value, 'the next attempt follows the highest one claimed, not the count of claims').toMatchObject({ task_ref: `session:${letters(session)}#0`, attempt: 6 });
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

  it('refuses a batch whose one check has a deadline it can\'t read before any check of it starts', async () => {
    await withHub(async (root, home) => {
      const work = repo(home, 'work', true);
      writeFileSync(join(work, '.deepbuild', 'done.yaml'), 'checks:\n  unit: { type: command, run: "true" }\n  slow: { type: command, run: "true", deadline: soon }\n');
      git(work, 'commit', '-qam', 'deadline');
      writeFileSync(join(home, '.claude.json'), JSON.stringify({ projects: { [work]: { hasTrustDialogAccepted: true } } }));
      const session = '8e3f5c4b-ad84-4f6b-9a8b-3c9dbe5f7a43';
      await opened(root, home, session, work);
      const own = mcp(home, work, false);
      await own.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kit', version: '0' } });
      try {
        expect((await own.call('deep_claim', {})).isError).toBe(false);
        const ran = await own.call('deep_run', { check: 'all', claim: null });
        expect(ran.value).toMatchObject({ code: 'pattern', path: '/checks/slow/deadline' });
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
        try {
          expect(db.prepare(`SELECT COUNT(*) AS n FROM events WHERE kind = 'run.started'`).get(), 'unit, listed first, never started').toEqual({ n: 0 });
        } finally {
          db.close();
        }
      } finally {
        own.close();
      }
    });
  }, 120_000);

  it('names in its hint the arguments of a call to a tool it doesn\'t answer only while they are short', () => {
    const hinted = (args: Obj): Obj | undefined => { try { checkArguments('deep_runs', args); } catch (error) { return (error as { refusal?: Obj }).refusal?.next; } return undefined; };
    expect(hinted({ check: 'x'.repeat(2000), claim: null })).toEqual({ tool: 'deep_run', example_args: {} });
  });

  it('refuses a tool the hub doesn\'t answer as not_found, naming the nearest tool to call instead', () => {
    let refused: Obj | undefined;
    try { checkArguments('deep_runs', { check: 'unit', claim: null }); } catch (error) { refused = (error as { refusal?: Obj }).refusal; }
    expect(refused).toMatchObject({ code: 'not_found', path: '/params/tool', next: { tool: 'deep_run', example_args: { check: 'unit', claim: null } } });
  });
});
