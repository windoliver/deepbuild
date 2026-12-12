import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { checkArguments } from '../src/tools.js';
import { batchVerdict } from '../src/mcp-operations.js';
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
        const together = await Promise.all([own.call('deep_claim', {}), own.call('deep_claim', {})]);
        expect(together.map((c) => c.value.attempt as number).sort(), 'two claims made at once take two attempts').toEqual([7, 8]);
        const fast = await own.request('tools/call', { name: 'deep_run', arguments: { check: 'fast', claim: null } });
        expect(JSON.parse(fast.result.content[0].text), 'no check has a clean run timed into the fast lane yet').toMatchObject({ code: 'not_found', path: '/params/arguments/check' });
        expect(hintOf(fast)).toEqual({ next: { tool: 'deep_run', example_args: { check: 'all', claim: null } } });
        const stray = await own.call('deep_claim', { task_ref: `session:${letters(session)}#vllm` });
        expect(stray.isError, 'a handle no task names is still claimed (#5146)').toBe(false);
        expect(stray.value.task_ref).toBe(`session:${letters(session)}#vllm`);
        expect(stray.value.no_task, 'a session with no open task has no task to point to').toBeUndefined();
        expect(stray.value.next).toBeUndefined();
      } finally {
        own.close();
      }
    });
  }, 120_000);

  it('names the spec\'s checks a batch left unasked, and says which changes a claim at HEAD leaves out', async () => {
    await withHub(async (root, home) => {
      const work = join(home, 'counted');
      mkdirSync(join(work, '.deepbuild'), { recursive: true });
      writeFileSync(join(work, '.deepbuild', 'done.yaml'), 'checks:\n  unit: { type: command, run: "node --test ok.test.mjs" }\n  lint: { type: command, run: "node --test ok.test.mjs" }\n');
      writeFileSync(join(work, 'ok.test.mjs'), "import test from 'node:test';\ntest('ok', () => {});\n");
      git(work, 'init', '-q');
      git(work, 'add', '-A');
      git(work, 'commit', '-qm', 'work');
      writeFileSync(join(home, '.claude.json'), JSON.stringify({ projects: { [work]: { hasTrustDialogAccepted: true } } }));
      const session = '0b5e2c7d-41a9-4f3e-9d6c-3e8f1a2b4c57';
      await opened(root, home, session, work);
      const own = mcp(home, work, false);
      await own.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kit', version: '0' } });
      try {
        const clean = await own.call('deep_claim', {});
        expect(clean.value.uncommitted, 'a clean worktree leaves nothing out').toBeUndefined();
        writeFileSync(join(work, 'ok.test.mjs'), "import test from 'node:test';\ntest('ok', () => {});\ntest('more', () => {});\n");
        const dirty = await own.call('deep_claim', {});
        expect(dirty.value.commit).toBe(git(work, 'rev-parse', 'HEAD'));
        expect(String(dirty.value.uncommitted), JSON.stringify(dirty.value)).toMatch(/^1 tracked file changed in .* isn't in this claim/);
        const some = await own.call('deep_run', { check: 'unit', claim: null });
        expect(some.value.results.map((r: Obj) => r.check), JSON.stringify(some.value)).toEqual(['unit']);
        expect(some.value.unasked).toEqual(['lint']);
        const all = await own.call('deep_run', { check: 'all', claim: null });
        expect(all.value.unasked, JSON.stringify(all.value)).toBeUndefined();
      } finally {
        own.close();
      }
    });
  }, 120_000);

  it('answers PASS for a batch only when every check of the spec ran and passed', () => {
    expect(batchVerdict(['passed', 'passed'], [])).toBe('PASS');
    expect(batchVerdict(['passed'], ['lint']), 'a check never asked is unrun').toBe('INCONCLUSIVE');
    expect(batchVerdict(['passed', 'unrun'], [])).toBe('INCONCLUSIVE');
    expect(batchVerdict(['passed', 'uncounted'], [])).toBe('INCONCLUSIVE');
    expect(batchVerdict(['passed', 'failed'], ['lint'])).toBe('FAIL');
  });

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
        const started = await own.request('tools/call', { name: 'deep_start', arguments: {} });
        expect(JSON.parse(started.result.content[0].text)).toMatchObject({ code: 'role' });
        expect(hintOf(started)).toEqual({ next: { tool: 'deep_status', example_args: {} } });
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

  it('names in its hint only the arguments of a call to a tool it doesn\'t answer that the nearest tool takes, and only while they are short', () => {
    const hinted = (tool: string, args: Obj): Obj | undefined => { try { checkArguments(tool, args); } catch (error) { return (error as { refusal?: Obj }).refusal?.next; } return undefined; };
    expect(hinted('deep_runs', { check: 'x'.repeat(2000), claim: null })).toEqual({ tool: 'deep_run', example_args: {} });
    expect(hinted('deep_statuss', { kind: 'taste', question: 'Ship it?' })).toEqual({ tool: 'deep_status', example_args: {} });
    expect(hinted('deep_runs', { check: 'unit', claim: null, kind: 'taste' })).toEqual({ tool: 'deep_run', example_args: { check: 'unit', claim: null } });
  });

  it('answers a batch whose one check can\'t start with the others\' runs, that check unrun and the verdict never PASS', async () => {
    await withHub(async (root, home) => {
      const work = repo(home, 'work', true);
      writeFileSync(join(work, '.deepbuild', 'done.yaml'), 'checks:\n  unit: { type: command, run: "true" }\n  bad: { type: command, run: "false" }\n  far: { type: command, run: "true", host: nowhere-4446 }\n');
      git(work, 'commit', '-qam', 'far');
      writeFileSync(join(home, '.claude.json'), JSON.stringify({ projects: { [work]: { hasTrustDialogAccepted: true } } }));
      const session = '9f4a6d5c-be95-4a7c-8b9c-4daecf6a8b54';
      await opened(root, home, session, work);
      const own = mcp(home, work, false);
      await own.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kit', version: '0' } });
      try {
        expect((await own.call('deep_claim', {})).isError).toBe(false);
        const ran = await own.call('deep_run', { check: 'all', claim: null });
        expect(ran.isError, JSON.stringify(ran.value)).toBe(false);
        const by = Object.fromEntries((ran.value.results as Obj[]).map((r) => [r.check, r]));
        for (const started of [by.unit, by.bad]) expect(started.run, `${String(started.check)} started: ${JSON.stringify(started)}`).toMatch(/^run:/);
        expect(by.bad.outcome, 'bad exits 1, so it never passes').not.toBe('passed');
        expect(by.far, 'far never started, and says why').toMatchObject({ outcome: 'unrun', run: null });
        expect(String(by.far.remediation)).toContain('nowhere-4446');
        expect(ran.value.verdict).not.toBe('PASS');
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
