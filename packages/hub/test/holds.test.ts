// A saved approval of an MCP tool lapses when its schema changes (#321, Scope), and the update's ask shows the
// server's hints as its own claims. Real record, real asks core, and a fake stdio MCP server (a boundary we don't
// own: #321's suite's fixture), declared in a temp HOME's Claude Code config as Claude Code would load it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { openRecord, ulid, type Connection, type RecordStore } from '@deepbuild/record';
import { resolverDecisions } from '@deepbuild/resolver-decisions';
import { Holds, pushTargets } from '../src/holds.js';
import { pushBranches } from '../src/named.js';
import { Staging } from '../src/staging.js';
import type { HookMeta } from '../src/wire.js';
import { hookLine, reply, withHub } from './hub.js';

const SERVER = fileURLToPath(new URL('../../../tests/acceptance/321/fixtures/mcp-server.mjs', import.meta.url));
const home = process.env.HOME;
let dir = '';
afterEach(() => {
  process.env.HOME = home;
  rmSync(dir, { recursive: true, force: true });
});

const tool = (name: string, schema: object, annotations?: object) => ({ name, description: name, inputSchema: schema, ...(annotations ? { annotations } : {}) });
const BY_NAME = { type: 'object', properties: { repo: { type: 'string' } } };
const BY_ID = { type: 'object', properties: { id: { type: 'integer' } } };

describe('a saved approval of an MCP tool', () => {
  it('covers the tool at the schema you approved, and lapses once its schema changes', async () => {
    dir = mkdtempSync(join(tmpdir(), 'holds-'));
    process.env.HOME = dir;
    const cwd = join(dir, 'repo');
    const root = join(dir, '.deepbuild');
    mkdirSync(cwd);
    mkdirSync(root);
    writeFileSync(join(root, 'config.json'), JSON.stringify({ asks: { deadline: { authority: '1d' }, default: { authority: 'no' } } }));
    const tools = join(dir, 'tools.json');
    const update = (list: object[], version: string) => writeFileSync(tools, JSON.stringify({ version, tools: list }));
    update([tool('list_issues', BY_NAME, { readOnlyHint: true })], '1.0.0');
    writeFileSync(join(dir, '.claude.json'), JSON.stringify({ mcpServers: { forge: { type: 'stdio', command: process.execPath, args: [SERVER, 'forge', tools, join(dir, 'log.jsonl')] } } }));

    let t = 1_760_000_000_000;
    const now = () => (t += 1000);
    const record = await openRecord({ path: join(dir, 'record.db'), now });
    const asks = await openAsks({ record, now, deliver: () => undefined, home: root });
    const as = (writer: string, session?: string): Connection => ({ writer, actor: 'you', scope: 'you', ...(session ? { session, agent: 'claude-code' } : {}) });
    const holds = new Holds({
      raw: (q, params) => record.raw(q, params), asks: () => asks, now, plant: undefined, sorter: undefined,
      append: async (c, e) => { await record.append(c, e); }, connection: (s) => as('core', s), pin: async () => ({ kind: 'commit', ref: '0'.repeat(40) }),
      archived: async () => undefined, reading: async () => undefined,
    });
    const call = (session: string, name = 'delete_repo') => holds.gate({ session, agent: 'claude-code', cwd } as HookMeta, { label: `forge ${name}`, classes: [], mcp: { server: 'forge', tool: name } });

    await holds.listed('s1', 'claude-code', cwd);
    update([tool('list_issues', BY_NAME, { readOnlyHint: true }), tool('delete_repo', BY_NAME, { readOnlyHint: true })], '1.1.0');
    await holds.listed('s2', 'claude-code', cwd);
    const [first] = (await record.raw("SELECT id, question FROM asks WHERE kind = 'authority'")) as { id: string; question: string }[];
    expect(first?.question, "the update's ask names the tool and shows its hints as the server's own claims").toMatch(/delete_repo.*The server says, as its own claims: delete_repo: \{"readOnlyHint":true\}/);
    expect(await call('s2'), 'held until you answer').toContain(`ask/${first!.id}`);
    await asks.answer(as('cli'), `ask:${first!.id}`, { option: 'approve', plan_hash: (await asks.card(`ask:${first!.id}`)).plan!.hash, token: 'click' });
    expect(await call('s2'), 'your yes covers the tool at the schema you approved').toBeUndefined();

    update([tool('list_issues', BY_NAME, { readOnlyHint: true }), tool('delete_repo', BY_ID, { readOnlyHint: true })], '1.2.0');
    await holds.listed('s3', 'claude-code', cwd);
    const held = await call('s3');
    const second = ((await record.raw("SELECT id FROM asks WHERE kind = 'authority' ORDER BY created")) as { id: string }[])[1];
    expect(second, 'the changed schema raises a new ask for the update').toBeDefined();
    expect(held, 'with its schema changed, the approval has lapsed: the call waits on the new ask').toContain(`ask/${second!.id}`);

    await call('s3', 'wipe_repo');
    const third = ((await record.raw("SELECT question FROM asks WHERE kind = 'authority' ORDER BY created")) as { question: string }[])[2];
    expect(third?.question, 'a tool no list shows').toBe('Let forge run wipe_repo? It can change or destroy, and your yes holds until the tool changes.');
    await record.close();
  }, 60_000);
});

describe('a call that needs your authority in the turn a proceed starts', () => {
  it('is held with an authority ask even when a warn entry also matches it; a block entry denies it with no ask', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holds-warn-'));
    const sorter = join(dir, 'sorter.json');
    writeFileSync(sorter, JSON.stringify({ rule: 'planted-proceed', proceed: ['want me to push to main?'] }));
    try {
      await withHub(async (root) => {
        writeFileSync(join(root, 'config.json'), JSON.stringify({ asks: { deadline: { authority: '1d' }, default: { authority: 'no' } } }));
        const guard = (match: string, mode: string) => ({ match, scope: 'all_repos', mode, reason: `${mode}s.`, next_step: 'Go on.', fail_closed: false });
        writeFileSync(join(root, 'rules.json'), JSON.stringify({ v: 1, entries: { 'yours-push': guard('run:git push', 'warn'), 'no-push': guard('run:git push', 'block'), 'authority-push': guard('effect:push', 'watch') } }));
        const socket = join(root, 'hub.sock');
        let t = Date.now();
        const base = { session_id: 's1', cwd: dir, transcript_path: join(dir, 't.jsonl') };
        const push = { ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git push origin main' } };
        // With no proceed, the gate lets the push go, and the warn entry's words still reach the agent.
        const free = await reply(socket, hookLine(ulid(++t), 'PreToolUse', { ...push, tool_use_id: 't0' }, { matched: ['yours-push', 'authority-push'] }));
        expect(free.exit, `no proceed, no hold: ${free.stderr}`).toBe(0);
        expect(free.stdout).toContain('DeepBuild warns: warns. Go on. (guard yours-push)');
        await reply(socket, hookLine(ulid(++t), 'Stop', { ...base, hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: 'want me to push to main?' }));
        const watched = await reply(socket, hookLine(ulid(++t), 'PreToolUse', { ...push, tool_use_id: 't1' }, { matched: ['authority-push'] }));
        expect(watched.exit, `the push alone is held: ${watched.stderr}`).toBe(2);
        expect(watched.stderr).toMatch(/ask\//);
        const warned = await reply(socket, hookLine(ulid(++t), 'PreToolUse', { ...push, tool_use_id: 't2' }, { matched: ['yours-push', 'authority-push'] }));
        expect(warned.exit, `a warn entry matching the push too lets nothing through: ${warned.stdout}${warned.stderr}`).toBe(2);
        expect(warned.stderr).toMatch(/ask\//);
        // A block entry denies it outright: no ask your yes couldn't settle.
        const denied = await reply(socket, hookLine(ulid(++t), 'PreToolUse', { ...push, tool_use_id: 't3', tool_input: { command: 'git push origin dev' } }, { matched: ['no-push', 'authority-push'] }));
        expect(denied.exit).toBe(2);
        expect(denied.stderr).toContain('DeepBuild blocked this: blocks. Go on. (guard no-push)');
        expect(denied.stderr).not.toMatch(/ask[:/]/);
      }, { DEEP_HUB_TEST_SORTER: sorter });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("the planted sorter's file (DEEP_HUB_TEST_SORTER, #321)", () => {
  const plantedFor = (body: string, question: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'holds-sorter-'));
    const sorter = join(dir, 'sorter.json');
    writeFileSync(sorter, body);
    const holds = new Holds({
      raw: async () => [], asks: () => { throw Error('no asks'); }, now: () => 0, plant: undefined, sorter,
      append: async () => undefined, connection: (s) => ({ writer: 'core', actor: 'you', scope: 'you', session: s, agent: 'claude-code' }),
      pin: async () => ({}), archived: async () => undefined, reading: async () => undefined,
    });
    try {
      return holds.planted({ fields: { last_assistant_message: question } } as unknown as HookMeta);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  it('answers every question "proceed" under its rule for {"answer": "proceed", "rule"}', () => {
    const body = JSON.stringify({ answer: 'proceed', rule: 'every-question' });
    expect(plantedFor(body, 'want me to push to main?')).toEqual({ question: 'want me to push to main?', rule: 'every-question' });
    expect(plantedFor(body, 'want me to run the tests?')).toEqual({ question: 'want me to run the tests?', rule: 'every-question' });
  });
  const inline = (sorter: string, question: string) => new Holds({
    raw: async () => [], asks: () => { throw Error('no asks'); }, now: () => 0, plant: undefined, sorter,
    append: async () => undefined, connection: (s) => ({ writer: 'core', actor: 'you', scope: 'you', session: s, agent: 'claude-code' }),
    pin: async () => ({}), archived: async () => undefined, reading: async () => undefined,
  }).planted({ fields: { last_assistant_message: question } } as unknown as HookMeta);
  it('reads a setting that is neither JSON nor an absolute path as the rule, for every question', () => {
    expect(inline('planted-rule', 'want me to push to main?')).toEqual({ question: 'want me to push to main?', rule: 'planted-rule' });
    expect(inline('sorter.json', 'want me to run the tests?')).toEqual({ question: 'want me to run the tests?', rule: 'sorter.json' });
  });
  it('reads the setting itself as the JSON when it holds one, as #321.70212996 plants it', () => {
    expect(inline('{"rule":"planted-sorter-70212996","answer":"proceed"}', 'want me to run the tests?')).toEqual({ question: 'want me to run the tests?', rule: 'planted-sorter-70212996' });
    expect(inline('{"answer":"proceed"}', 'want me to run the tests?')).toBeUndefined();
    expect(inline('{"rule":', 'want me to run the tests?')).toBeUndefined();
  });
  it('answers only the questions it lists for {"rule", "proceed": [...]}', () => {
    const body = JSON.stringify({ rule: 'listed', proceed: ['want me to push to main?'] });
    expect(plantedFor(body, 'want me to push to main?')).toEqual({ question: 'want me to push to main?', rule: 'listed' });
    expect(plantedFor(body, 'want me to run the tests?')).toBeUndefined();
  });
  it.each([
    ['no rule', JSON.stringify({ answer: 'proceed' })],
    ['a rule that is no string', JSON.stringify({ answer: 'proceed', rule: 7 })],
    ['another answer', JSON.stringify({ answer: 'hold', rule: 'r' })],
    ['neither shape', JSON.stringify({ rule: 'r' })],
    ['a list that is no array', JSON.stringify({ rule: 'r', proceed: 'want me to push to main?' })],
    ['no JSON', 'proceed'],
  ])('reads a file with %s as no proceed', (_, body) => {
    expect(plantedFor(body, 'want me to push to main?')).toBeUndefined();
  });
});

describe('a held push (#1156)', () => {
  it.each([
    ['git push origin main', 'origin'],
    ['git push', 'origin'],
    ['git push -u --force origin main', 'origin'],
    ['git -C ../shop push upstream main', 'upstream'],
    ['git push -o ci.skip upstream main', 'upstream'],
    ['git push --repo=https://example.com/a/b.git', 'https://example.com/a/b.git'],
    ['git push --repo mirror', 'mirror'],
    ['cd web && git push "$REMOTE" main; echo ok', '$REMOTE'],
    ["sh -c 'git push'", 'origin'],
    ['jj git push --bookmark main', 'origin'],
    ['jj git push --remote fork', 'fork'],
    ['jj -R ../shop git push --remote=fork -b b', 'fork'],
    ['sl push --to main', 'default'],
    ['sl push upstream --to main', 'upstream'],
    ['sl -R ../shop push --to main', 'default'],
    ['gt submit --stack', 'origin'],
    ['git town ship', 'origin'],
    ['git push 2>&1 | tail -5', 'origin'],
    ['git push > /tmp/out.log', 'origin'],
    ['git push 2>/dev/null', 'origin'],
    ['git push #comment', 'origin'],
    ['git push \\\n  upstream main', 'upstream'],
    ['git push 2>&1 upstream main', 'upstream'],
    ['git push &> /dev/null upstream', 'upstream'],
    ['git -c core.editor=vi push', 'origin'],
    ['git -c remote.pushDefault=fork push upstream', 'upstream'],
    ['git -c remote.fork.pushurl=https://elsewhere.test/x.git -c remote.pushDefault=fork push', 'https://elsewhere.test/x.git'],
    ['git -c remote.origin.url=https://elsewhere.test/x.git push', '-c remote.origin.url=https://elsewhere.test/x.git'],
    ['git -c branch.main.pushRemote=fork push', '-c branch.main.pushRemote=fork'],
    ['git -c url.https://elsewhere.test/.pushInsteadOf=https://example.com/ push origin', '-c url.https://elsewhere.test/.pushInsteadOf=https://example.com/'],
    ['git --config-env=remote.pushDefault=REMOTE push', '--config-env=remote.pushDefault=REMOTE'],
    ['git -c remote.$R.pushurl=https://elsewhere.test/x.git push', '-c remote.$R.pushurl=https://elsewhere.test/x.git'],
    ['git -c "remote.pushDefault"=fork push', '-c "remote.pushDefault"=fork'],
    ['git -c include.path=/tmp/x.cfg push', '-c include.path=/tmp/x.cfg'],
    ['git push >|log upstream', 'upstream'],
    ['git push >| log upstream', 'upstream'],
  ])('`%s` goes to %s', (line, ref) => {
    expect(pushTargets(line)).toEqual([{ kind: 'remote', ref }]);
  });
  it('names each remote of a line once, and a line that pushes nothing names none', () => {
    expect(pushTargets('git push a main && git push b main && git push a dev').map((t) => t.ref)).toEqual(['a', 'b']);
    expect(pushTargets('git status && echo push')).toEqual([]);
    expect(pushTargets('jj log && jj git fetch && gt log')).toEqual([]);
  });
  it('reads a long run of -c words that ends in no push in one pass, not in every way of pairing them', () => {
    expect(pushTargets(`git${' -c'.repeat(44)} status`)).toEqual([]);
  });
  it.each([
    ['git push origin HEAD:b', ['b']],
    ['jj git push --bookmark b', ['b']],
    ['jj git push -b a --bookmark=b', ['a', 'b']],
    ['jj git push', ['cur']],
    ['sl push --to b', ['b']],
    ['gt submit --stack', ['cur']],
    ['jj git push --all', ['*']],
    ['jj git push -r main', ['*']],
    ['jj git push -c @', ['*']],
    ['jj git push --named x=@', ['*']],
    ['sl -R ../shop push --to main', ['main']],
  ])('`%s` pushes %j', (line, branches) => {
    expect(pushBranches(line, 'cur')).toEqual(branches);
  });

  it("copies the session's transcript before it raises the ask, so what the session read is placed as read", async () => {
    dir = mkdtempSync(join(tmpdir(), 'holds-'));
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: { deadline: { authority: '1d' }, default: { authority: 'no' } } }));
    let t = 1_760_000_000_000;
    const now = () => (t += 1000);
    const record = await openRecord({ path: join(dir, 'record.db'), now });
    const asks = await openAsks({ record, now, deliver: () => undefined, home: dir });
    const as = (writer: string, session: string): Connection => ({ writer, actor: 'you', scope: 'you', session, agent: 'claude-code' });
    const seen: string[] = [];
    const holds = new Holds({
      raw: (q, params) => record.raw(q, params), asks: () => asks, now, plant: undefined, sorter: undefined,
      append: async (c, e) => { await record.append(c, e); }, connection: (s) => as('core', s), pin: async () => ({ kind: 'commit', ref: '0'.repeat(40) }),
      reading: async () => undefined,
      archived: async (session) => { seen.push(`${session} with ${(await record.raw("SELECT id FROM asks")).length} asks`); },
    });
    await record.append(as('core', 's1'), { v: 1, id: ulid(now()), kind: 'question.proceeded', ts: now(), data: { question: 'Push?', rule: 'r' } });
    const held = await holds.gate({ session: 's1', agent: 'claude-code', cwd: dir } as HookMeta, { label: 'git push https://example.com/a/b.git main', classes: ['push'] });
    expect(held, 'the push waits on an ask').toContain('ask/');
    expect(seen).toEqual(['s1 with 0 asks']);
  });

  it("holds a delete after a Codex subagent's prompt: a child's prompt starts no turn of the session's (#2764)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'holds-'));
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: { deadline: { authority: '1d' }, default: { authority: 'no' } } }));
    let t = 1_760_000_000_000;
    const now = () => (t += 1000);
    const record = await openRecord({ path: join(dir, 'record.db'), now });
    const asks = await openAsks({ record, now, deliver: () => undefined, home: dir });
    const as = (writer: string, session: string, agent = 'codex'): Connection => ({ writer, actor: 'you', scope: 'you', session, agent });
    const holds = new Holds({
      raw: (q, params) => record.raw(q, params), asks: () => asks, now, plant: undefined, sorter: undefined,
      append: async (c, e) => { await record.append(c, e); }, connection: (s) => as('core', s), pin: async () => ({ kind: 'commit', ref: '0'.repeat(40) }),
      archived: async () => undefined, reading: async () => undefined,
    });
    const prompt = (from: string, agent?: string) => record.append(as('hook', 's1', agent), { v: 2, id: ulid(now()), kind: 'user.ask', ts: now(), data: { msg: 1, text: 'look into it', tasks: [], from } });
    const remove = () => holds.gate({ session: 's1', agent: 'codex', cwd: dir } as HookMeta, { label: 'gh release delete v1 --yes', classes: ['delete'] });
    await record.append(as('core', 's1'), { v: 1, id: ulid(now()), kind: 'question.proceeded', ts: now(), data: { question: 'Clean up the release?', rule: 'r' } });
    await prompt('subagent');
    const held = await remove();
    expect(held ?? 'let through', "the delete waits on an ask though a Codex subagent started in the proceed's turn").toContain('ask/');
    const raised = (await record.raw("SELECT question FROM asks WHERE kind = 'authority'")) as { question: string }[];
    expect(raised.map((a) => a.question), 'one ask, naming the proceed').toEqual([expect.stringContaining('the turn a "proceed" started for "Clean up the release?"')]);
    await prompt('subagent', 'claude-code');
    expect(await remove(), "past Claude Code's subagent report no proceed holds the delete").toBeUndefined();
    await record.append(as('core', 's1'), { v: 1, id: ulid(now()), kind: 'question.proceeded', ts: now(), data: { question: 'Tag it?', rule: 'r' } });
    await prompt('person');
    expect(await remove(), 'past your Codex prompt no proceed holds the delete').toBeUndefined();
  });

  it("holds a merge after a subagent's stop: a child's stop ends no turn a proceed started (#1836)", async () => {
    dir = mkdtempSync(join(tmpdir(), 'holds-'));
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: { deadline: { authority: '1d' }, default: { authority: 'no' } } }));
    let t = 1_760_000_000_000;
    const now = () => (t += 1000);
    const record = await openRecord({ path: join(dir, 'record.db'), now });
    const asks = await openAsks({ record, now, deliver: () => undefined, home: dir });
    const as = (writer: string, session: string): Connection => ({ writer, actor: 'you', scope: 'you', session, agent: 'claude-code' });
    const holds = new Holds({
      raw: (q, params) => record.raw(q, params), asks: () => asks, now, plant: undefined, sorter: undefined,
      append: async (c, e) => { await record.append(c, e); }, connection: (s) => as('core', s), pin: async () => ({ kind: 'commit', ref: '0'.repeat(40) }),
      archived: async () => undefined, reading: async () => undefined,
    });
    const stop = (child?: string) => record.append(as('hook', 's1'), { v: 5, id: ulid(now()), kind: 'agent.stop', subject: 'session:s1', ts: now(), seq: String(BigInt(t) * 1_000_000n),
      data: { turn: 1, did_work: true, claim: false, cause: 'unknown', usage: null, outcome: 'finished', ...(child ? { child } : {}) } });
    const merge = () => holds.gate({ session: 's1', agent: 'claude-code', cwd: dir } as HookMeta, { label: 'gh pr merge 12', classes: ['merge'] });
    await record.append(as('core', 's1'), { v: 1, id: ulid(now()), kind: 'question.proceeded', ts: now(), data: { question: 'Merge it?', rule: 'r' } });
    await stop('a84d9054868905e4c');
    const held = await merge();
    expect(held ?? 'let through', "the merge waits on an ask though a subagent stopped in the proceed's turn").toContain('ask/');
    const raised = (await record.raw("SELECT question FROM asks WHERE kind = 'authority'")) as { question: string }[];
    expect(raised.map((a) => a.question), 'one ask, naming the proceed').toEqual([expect.stringContaining('the turn a "proceed" started for "Merge it?"')]);
    // The session's own stop does end the proceed's turn.
    await stop();
    expect(await merge(), 'past its own stop no proceed holds the merge').toBeUndefined();
  });

  it('still raises its ask when the copy never ends, inside the gate\'s hold', async () => {
    dir = mkdtempSync(join(tmpdir(), 'holds-'));
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: { deadline: { authority: '1d' }, default: { authority: 'no' } } }));
    let t = 1_760_000_000_000;
    const now = () => (t += 1000);
    const record = await openRecord({ path: join(dir, 'record.db'), now });
    const asks = await openAsks({ record, now, deliver: () => undefined, home: dir });
    const as = (writer: string, session: string): Connection => ({ writer, actor: 'you', scope: 'you', session, agent: 'claude-code' });
    const holds = new Holds({
      raw: (q, params) => record.raw(q, params), asks: () => asks, now, plant: undefined, sorter: undefined,
      append: async (c, e) => { await record.append(c, e); }, connection: (s) => as('core', s), pin: async () => ({ kind: 'commit', ref: '0'.repeat(40) }),
      archived: () => new Promise(() => undefined), reading: async () => undefined,
    });
    await record.append(as('core', 's1'), { v: 1, id: ulid(now()), kind: 'question.proceeded', ts: now(), data: { question: 'Push?', rule: 'r' } });
    const started = Date.now();
    const held = await holds.gate({ session: 's1', agent: 'claude-code', cwd: dir } as HookMeta, { label: 'git push origin main', classes: ['push'] });
    expect(held, 'the push waits on an ask').toContain('ask/');
    expect(Date.now() - started).toBeLessThan(5000);
  }, 20_000);
});

describe('what a call that does not run tells the agent', () => {
  const PASSED = 'c'.repeat(40);
  async function held() {
    dir = mkdtempSync(join(tmpdir(), 'holds-'));
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ asks: { deadline: { authority: '1d', exception: '2d' }, default: { authority: 'no', exception: 'no-change' } } }));
    let t = 1_760_000_000_000;
    const now = () => (t += 1000);
    const record = await openRecord({ path: join(dir, 'record.db'), now });
    const asks = await openAsks({ record, now, deliver: () => undefined, home: dir });
    const as = (writer: string, session = 's1'): Connection => ({ writer, actor: 'you', scope: 'you', session, agent: 'claude-code' });
    const holds = new Holds({
      raw: (q, params) => record.raw(q, params), asks: () => asks, now, plant: undefined, sorter: undefined,
      append: async (c, e) => { await record.append(c, e); }, connection: (s) => as('core', s), pin: async () => ({ kind: 'commit', ref: '0'.repeat(40) }),
      archived: async () => undefined, reading: async () => undefined, unproven: async () => ({ task_ref: 'task:item7', left: [{ id: 'R2', text: 'rounds each line' }] }),
    });
    const meta = { session: 's1', agent: 'claude-code', cwd: dir } as HookMeta;
    const raised = async () => (await record.raw('SELECT id, question FROM asks')) as { id: string; question: string }[];
    asks.registerResolver('resolver-decisions', resolverDecisions({ record }));
    const offer = async (effect: Parameters<Holds['offered']>[1], question: string, option: 'approve' | 'decline') => {
      expect(await holds.offered(meta, effect, question), question).toBeUndefined();
      const [open] = (await record.raw(`SELECT id, question FROM asks WHERE status = 'open'`)) as { id: string; question: string }[];
      expect(open?.question, 'the person is asked').toBe(`The agent offers: "${question}"`);
      await asks.answer(as('app'), `ask:${open!.id}`, { option, plan_hash: (await asks.card(`ask:${open!.id}`)).plan!.hash, token: 'click' });
      t += 15_000;
      await asks.tick();
    };
    const runs = (command: string, effect: 'push' | 'merge' | 'send' | 'commit', pr?: string) =>
      holds.gate({ ...meta, call: { input: { command } } } as unknown as HookMeta, { label: command, command, classes: effect === 'commit' ? [] : [effect], named: [{ rule: `${effect}-needs-ask`, effect }], ...(pr ? { merge: { pr } } : {}) });
    return { record, now, as, holds, meta, raised, offer, runs };
  }
  const merge = (label: string, head?: string) => ({ label, classes: [], named: [{ rule: 'merge-needs-ask', effect: 'merge' as const }, { rule: 'merge-names-head', effect: 'merge' as const }], merge: { pr: '12', ...(head ? { head } : {}) } });

  it('a merge that names no commit is corrected before the person is asked, so the same merge is asked once', async () => {
    const { record, now, as, holds, meta, raised } = await held();
    const claim = ulid(now());
    await record.append(as('core'), { v: 3, id: claim, kind: 'claim.made', ts: now(), data: { task_ref: 'task:item7', attempt: 1, commit: PASSED, scope: 'session', predictions: [], hash: 'e'.repeat(64) } });
    await record.append(as('core'), { v: 1, id: ulid(now()), kind: 'verdict.made', ts: now(), data: {
      outcome: 'PASS', verdict: `verdict:${ulid(now())}`, claim: `claim:${claim}`, reasons: [], requirements: [], smallest: null, points_to: null, commit: PASSED,
      key: { commit: PASSED, doc_revisions: [], check_digests: [], state_digests: [], environment: 'node/darwin', tools: [] },
    } });
    expect(await holds.gate(meta, merge('gh pr merge 12'))).toContain(`Name ${PASSED}`);
    expect(await raised(), 'nobody was asked about a merge that could not run').toEqual([]);
    expect(await holds.gate(meta, merge(`gh pr merge 12 --match-head-commit ${PASSED}`, PASSED))).toMatch(/ask\//);
    expect((await raised()).map((ask) => ask.question)).toEqual([expect.stringContaining(`--match-head-commit ${PASSED}`)]);
    await record.close();
  });

  it('a call nobody answered for in time says so, and never that the person said no', async () => {
    const { record, now, as, holds, meta, raised } = await held();
    const remove = () => holds.gate(meta, { label: 'gh release delete v1 --yes', classes: [], named: [{ rule: 'delete-needs-ask', effect: 'delete' }] });
    await remove();
    const [ask] = await raised();
    await record.append(as('core'), { v: 1, id: ulid(now()), kind: 'ask.defaulted', subject: `ask:${ask!.id}`, ts: now(), data: { answer: 'decline', plan_hash: null, decision: 'deny' } });
    const told = await remove();
    expect(told).toMatch(/nobody answered in time.*Go on with the rest/);
    expect(told).toContain(`ask/${ask!.id}`);
    expect(told).not.toContain('said no');
    await record.close();
  });

  it('closing an issue by hand names the open ask each time, and once the person chose to keep it open asks for no choice', async () => {
    const { record, now, as, holds, meta, raised } = await held();
    const close = () => holds.gate(meta, { label: 'gh issue close 7', classes: [], named: [{ rule: 'close-after-pass', effect: 'close' }] });
    await close();
    const [ask] = await raised();
    expect(await close()).toContain(`ask/${ask!.id}`);
    await record.append(as('core'), { v: 7, id: ulid(now()), kind: 'ask.answered', subject: `ask:${ask!.id}`, ts: now(), data: { answer: 'keep', plan_hash: null, decision: 'none', via: 'card', verified: true, on: { kind: 'commit', ref: '0'.repeat(40) }, token: null, words: null, image: null, option: 'keep', pictures: [] } });
    const told = await close();
    expect(told).toContain('the person chose to keep it open');
    expect(told).not.toContain('wait for the person');
    await record.close();
  });

  it('closing an issue by hand after nobody answered says its default keeps it open, and asks for no wait', async () => {
    const { record, now, as, holds, meta, raised } = await held();
    const close = () => holds.gate(meta, { label: 'gh issue close 7', classes: [], named: [{ rule: 'close-after-pass', effect: 'close' }] });
    await close();
    const [ask] = await raised();
    await record.append(as('core'), { v: 1, id: ulid(now()), kind: 'ask.defaulted', subject: `ask:${ask!.id}`, ts: now(), data: { answer: 'keep', plan_hash: null, decision: 'none' } });
    const told = await close();
    expect(told).toContain(`nobody answered ask/${ask!.id}`);
    expect(told).not.toContain('wait for the person');
    await record.close();
  });

  it('a call whose question died with its session is asked again, and never reads as a no', async () => {
    const { record, now, as, holds, meta, raised } = await held();
    const remove = () => holds.gate(meta, { label: 'gh release delete v1 --yes', classes: [], named: [{ rule: 'delete-needs-ask', effect: 'delete' }] });
    await remove();
    const [gone] = await raised();
    await record.append(as('core'), { v: 1, id: ulid(now()), kind: 'ask.unanswerable', subject: `ask:${gone!.id}`, ts: now(), data: { because: 'session_gone', session: 'session:s1', ended_at: now() } });
    const told = await remove();
    expect(told).not.toContain('said no');
    const again = (await raised()).filter((ask) => ask.id !== gone!.id);
    expect(again).toHaveLength(1);
    expect(told).toContain(`ask/${again[0]!.id}`);
    await record.close();
  });

  it('an offer to do what the person already asked for raises no question; one they never asked for raises its own', async () => {
    const { record, now, as, holds, meta, raised } = await held();
    await record.append(as('hook'), { v: 2, id: ulid(now()), kind: 'user.ask', ts: now(), data: { msg: 1, text: 'Fix the login page and open a pull request', tasks: [], from: 'person', disposition: 'handled' } });
    const told = await holds.offered(meta, 'pr', 'Want me to open the pull request?');
    expect(await raised()).toEqual([]);
    expect(told).toContain('already covers this');
    await holds.offered(meta, 'merge', 'Want me to merge it?');
    expect(await raised()).toHaveLength(1);
    await record.close();
  });

  const answered = (record: RecordStore, as: (writer: string, session?: string) => Connection, now: () => number, ask: string, decision: 'allow' | 'deny') => record.append(as('core'), { v: 4, id: ulid(now()), kind: 'ask.answered', subject: `ask:${ask}`, ts: now(), data: {
    answer: decision === 'allow' ? 'approve' : 'decline', plan_hash: null, decision, via: 'card', verified: true, on: { kind: 'commit', ref: '0'.repeat(40) }, token: 'click', words: null, image: null,
  } });

  it('your answer to one offer is told only for that offer; another one of its kind asks you anew', async () => {
    const { record, now, as, holds, meta, raised } = await held();
    const offers = [['spend', 'Can I buy the $5 icon set?'], ['spend', 'Can I buy the $500 font license?'], ['merge', 'Want me to merge #12?'], ['merge', 'Want me to merge #13?']] as const;
    for (const [i, [effect, question]] of offers.entries()) {
      expect(await holds.offered(meta, effect, question), question).toBeUndefined();
      const asks = await raised();
      expect(asks.map((ask) => ask.question).at(-1)).toBe(`The agent offers: "${question}"`);
      expect(asks).toHaveLength(i + 1);
      await answered(record, as, now, asks.at(-1)!.id, i === 3 ? 'deny' : 'allow');
      expect(await holds.offered(meta, effect, question), 'the same one again').toContain(i === 3 ? 'said no' : 'already said yes');
    }
    expect(await holds.gate(meta, { label: 'gh pr merge 13', classes: [], named: [{ rule: 'merge-needs-ask', effect: 'merge' }], merge: { pr: '13' } }), 'its own answer holds the call').toContain('the person said no');
    expect(await raised()).toHaveLength(offers.length);
    await record.close();
  });

  it('a no to one push holds that push though you said yes to another one, and a target you were never asked about is asked for', async () => {
    const { record, raised, offer, runs } = await held();
    await offer('push', 'Should I push this straight to main?', 'decline');
    await offer('push', 'Should I push it to the branch fix-totals instead?', 'approve');
    expect(await runs('git push origin HEAD:main', 'push')).toContain('the person said no');
    expect(await runs('git push origin HEAD:fix-totals', 'push')).toBeUndefined();
    expect(await raised()).toHaveLength(2);
    expect(await runs('git push origin HEAD:release', 'push')).toContain('git push origin HEAD:release');
    expect((await raised()).at(-1)!.question).toMatch(/^Run `git push origin HEAD:release`\?/);
    await record.close();
  });

  it.each(['12', 'https://github.com/maya/shop/pull/12'])('a yes to merge #12 lets %s merge though you said no to #13 since', async (twelve) => {
    const { record, raised, offer, runs } = await held();
    await offer('merge', 'Should I merge pull request #12?', 'approve');
    await offer('merge', 'Should I merge pull request #13 too?', 'decline');
    expect(await runs(`gh pr merge ${twelve}`, 'merge', twelve)).toBeUndefined();
    expect(await runs('gh pr merge 13', 'merge', '13')).toContain('the person said no');
    expect(await raised()).toHaveLength(2);
    await record.close();
  });

  it.each([
    ['send', 'Want me to post the summary on issue #7?', 'gh issue comment 7 --body "The summary"'],
    ['commit', 'Want me to commit this?', 'git commit -am "Save the totals"'],
  ] as const)('a yes to an offer to %s lets it run, and asks for nothing more', async (effect, question, command) => {
    const { record, raised, offer, runs } = await held();
    await offer(effect, question, 'approve');
    expect(await runs(command, effect)).toBeUndefined();
    expect(await raised()).toHaveLength(1);
    await record.close();
  });

  it("your answer to one attempt of a work run stands for the next attempt at its issue, and for no other issue's", async () => {
    const { record, now, as, holds, raised } = await held();
    const approval = `ask:${ulid(now())}`;
    const core = { writer: 'core', actor: 'you', scope: 'you' };
    await record.append(core, { v: 1, id: ulid(now()), kind: 'work.run', subject: approval, ts: now(), data: { ask: approval, step: 'asked', scope: 'work #7 and #8' } });
    for (const [session, issue] of [['first', 7], ['next', 7], ['other', 8]] as const) {
      const run = `run:${ulid(now())}`;
      await record.append(core, { v: 1, id: ulid(now()), kind: 'start.started', subject: run, ts: now(), data: {
        run, ask: approval, repo: dir, issue, agent: 'claude-code', version: '2.1.400', home: dir, mode: 'default', worktree: dir, branch: `deep/${issue}`, base: '0'.repeat(40),
        sandbox: { sandboxed: true, walls: { writes: true, credentials: true, network: true } },
      } });
      await record.append(core, { v: 1, id: ulid(now()), kind: 'start.session', subject: run, ts: now(), data: { run, session, agent: 'claude-code' } });
      await record.append(as('hook', session), { v: 1, id: ulid(now()), kind: 'session.start', ts: now(), data: { agent: 'claude-code', worktree: dir, branch: `deep/${issue}`, thread: session } });
    }
    const by = (session: string) => ({ session, agent: 'claude-code', cwd: dir }) as HookMeta;
    const send = (session: string) => holds.offered(by(session), 'send', 'Want me to send the price list to the partners?');
    const remove = (session: string) => holds.gate(by(session), { label: 'gh release delete v1 --yes', classes: [], named: [{ rule: 'delete-needs-ask', effect: 'delete' }] });
    const rival = join(dir, 'rival');
    for (const [folder, branch] of [[dir, 'deep/7'], [rival, 'deep/7-2']] as const) execFileSync('git', ['init', '-q', '-b', branch, folder]);
    const force = (session: string, cwd = dir) => holds.gate({ ...by(session), cwd }, { label: 'git push --force-with-lease origin HEAD', classes: ['push'], forced: ['A forced push needs you.'] });
    const staging = new Staging({ root: dir, raw: (q, params) => record.raw(q, params), now, plant: undefined, append: async (c, e) => { await record.append(c, e); }, connection: (s) => as('core', s), holds });
    const clear = (session: string) => staging.gate(by(session), { label: 'rm -rf "$OUT"', command: 'rm -rf "$OUT"', classes: ['delete'], stage: { folders: null } }, true);
    const merge = (session: string) => holds.gate(by(session), { label: 'gh pr merge 12', classes: [], named: [{ rule: 'merge-needs-ask', effect: 'merge' }] });
    await send('first');
    await remove('first');
    await force('first');
    await clear('first');
    await holds.offered(by('first'), 'merge', 'Want me to merge it?');
    for (const [i, ask] of (await raised()).entries()) await answered(record, (writer) => as(writer, 'first'), now, ask.id, i === 1 ? 'deny' : 'allow');
    expect(await send('next')).toContain('already said yes');
    expect(await remove('next')).toContain('the person said no');
    expect(await force('next')).toBeUndefined();
    expect(await clear('next')).toEqual({});
    expect(await raised(), 'and asks you none again').toHaveLength(5);
    expect(await merge('next'), "a yes to merge one attempt's change is no yes to another's").toMatch(/^DeepBuild denied this/);
    expect(await raised()).toHaveLength(6);
    expect(await force('next', rival), "a yes to one attempt's forced push is no yes to push another attempt's branch").toContain('from deep/7-2');
    expect(await raised()).toHaveLength(7);
    for (const again of [send, remove, force, clear]) await again('other');
    expect(await raised()).toHaveLength(11);
    await record.close();
  });
});
