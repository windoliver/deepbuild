import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, expect, it, vi } from 'vitest';
import { letters, openRecord } from '@deepbuild/record';
import { ulid } from '../src/wire.js';
import { hookLine, recorded, reply, session, withHub } from './hub.js';

const PATH_RULE = 'Export one function per file';
const TYPED_RULE = 'Name every branch after its issue number';
const lateReply = join(mkdtempSync(join(tmpdir(), 'rules-told-again-')), 'on');
afterAll(() => rmSync(dirname(lateReply), { recursive: true, force: true }));

function agent(root: string, home: string, id: string) {
  const s = session(home, id);
  const socket = join(root, 'hub.sock');
  const line = (event: string, extra: Record<string, unknown>) => hookLine(ulid(Date.now()), event, s.payload(event, extra));
  return {
    id,
    socket,
    start: (source = 'startup') => line('SessionStart', { source }),
    call: (tool = 'Read', file = 'x.ts') => line('PreToolUse', { tool_name: tool, tool_input: { file_path: join(s.work, 'app', file), content: '' }, tool_use_id: ulid(Date.now()) }),
    prompt: (text: string) => {
      const promptId = ulid(Date.now());
      appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', promptId, sessionId: id, timestamp: new Date().toISOString(), origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human', message: { role: 'user', content: text } })}\n`);
      return line('UserPromptSubmit', { prompt: text, prompt_id: promptId });
    },
    hears: async (rule: string, hook: string) => (await reply(socket, hook)).stdout.includes(rule),
  };
}

function repo(home: string): void {
  const work = join(home, 'work');
  mkdirSync(join(work, 'app'), { recursive: true });
  writeFileSync(join(work, 'app', 'AGENTS.md'), `- ${PATH_RULE}\n`);
  writeFileSync(join(work, 'app', 'x.ts'), '');
  execFileSync('git', ['init', '-q', work]);
  execFileSync('git', ['-C', work, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'base']);
}

async function everyPathLeasedTo(root: string, session: string): Promise<void> {
  const record = await openRecord({ path: join(root, 'ledger.db'), now: Date.now });
  const ts = Date.now();
  const id = ulid(ts);
  const resource = { host: 'local', kind: 'path', key: '**' };
  await record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 3, id, kind: 'lease.acquired', subject: `lease:${id}`, ts, data: { resource, holder: `session:${letters(session)}`, mode: 'exclusive', expires: ts + 86_400_000 } });
  await record.close();
}

async function spooledLate(root: string, hook: string): Promise<void> {
  const spool = join(root, 'spool');
  mkdirSync(spool, { recursive: true, mode: 0o700 });
  writeFileSync(join(spool, 'spool.jsonl'), `${JSON.stringify({ ...JSON.parse(hook) as object, late: true })}\n`, { mode: 0o600 });
  await vi.waitUntil(() => !readdirSync(spool).some((f) => f.endsWith('.jsonl')), { timeout: 20_000, interval: 50 });
}

async function leftBeforeItsReply(socket: string, hook: string, built?: () => Promise<unknown>): Promise<void> {
  writeFileSync(lateReply, '');
  const sock = net.connect(socket);
  const held = await new Promise<boolean>((resolve, reject) => {
    let got = '';
    sock.on('error', reject);
    sock.on('data', (d) => {
      got += d;
      const lines = got.split('\n');
      if (lines.length === 2) sock.write(hook);
      if (lines.length > 2) resolve((JSON.parse(lines[1]!) as { hold_until_ms: number | null }).hold_until_ms !== null);
    });
  });
  expect(held, 'the hub holds this hook, so its reply comes after its acknowledgement').toBe(true);
  await built?.();
  sock.destroy();
  await new Promise((closed) => sock.once('close', closed));
  rmSync(lateReply);
}

it('a path rule in a reply deep-hook did not wait for is told at the next call in its scope, once, and again after a compaction whose hook came late', async () => {
  await withHub(async (root, home) => {
    repo(home);
    const a = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000001');
    await reply(a.socket, a.start());
    const unread = a.call();
    expect(await a.hears(PATH_RULE, unread), 'the rule is in the reply deep-hook did not wait for').toBe(true);
    await spooledLate(root, unread);
    const [carrying, bare] = [a.call(), a.call()];
    expect([await a.hears(PATH_RULE, carrying), await a.hears(PATH_RULE, bare)], 'the next two calls in the rule\'s scope').toEqual([true, false]);
    await spooledLate(root, bare);
    expect(await a.hears(PATH_RULE, a.call()), 'the call after a late hook whose reply carried no rule').toBe(false);
    await spooledLate(root, a.start('compact'));
    expect([await a.hears(PATH_RULE, a.call()), await a.hears(PATH_RULE, a.call())], 'the first two calls after the compaction').toEqual([true, false]);
  });
}, 60_000);

it('a path rule whose hook left before its held reply is told at the next call in its scope, once, and the record names that delivery alone', async () => {
  await withHub(async (root, home) => {
    repo(home);
    const other = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000002');
    await reply(other.socket, other.start());
    await reply(other.socket, other.call('Write', 'y.ts'));
    const a = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000003');
    await reply(a.socket, a.start());
    await leftBeforeItsReply(a.socket, a.call());
    expect([await a.hears(PATH_RULE, a.call()), await a.hears(PATH_RULE, a.call())], 'the next two calls in the rule\'s scope').toEqual([true, false]);
    expect(await recorded(root, a.id, 'tool.before', 3)).toBe(3);
    expect(await recorded(root, a.id, 'session.rules_delivered', 2), 'the set given at the start, and one notice').toBe(2);
  }, { DEEP_HUB_TEST_LATE_REPLY: lateReply });
}, 60_000);

it('a path rule whose call DeepBuild denied is told at the next call in its scope, once', async () => {
  await withHub(async (root, home, hub) => {
    repo(home);
    const [holder, a] = [agent(root, home, '0d8f1f0e-0344-4000-8000-000000000008'), agent(root, home, '0d8f1f0e-0344-4000-8000-000000000009')];
    await hub.restart({}, () => everyPathLeasedTo(root, holder.id));
    await reply(holder.socket, holder.start());
    await reply(a.socket, a.start());
    await vi.waitUntil(async () => (await reply(a.socket, a.call('Write', '../outside.ts'))).exit === 2, { timeout: 20_000, interval: 50 });
    expect((await reply(a.socket, a.call('Write', 'y.ts'))).exit, 'only the holder of the lease writes here').toBe(2);
    expect([await a.hears(PATH_RULE, a.call()), await a.hears(PATH_RULE, a.call())], 'the next two calls in the rule\'s scope').toEqual([true, false]);
  });
}, 60_000);

it('a rule goes with the next call or prompt, once, when the late line of the hook that carried it is read before that hook is answered', async () => {
  await withHub(async (root, home) => {
    repo(home);
    const [a, b] = [agent(root, home, '0d8f1f0e-0344-4000-8000-000000000010'), agent(root, home, '0d8f1f0e-0344-4000-8000-000000000011')];
    await reply(a.socket, a.start());
    const call = a.call();
    await spooledLate(root, call);
    expect(await a.hears(PATH_RULE, call), 'the rule is in the reply deep-hook did not wait for').toBe(true);
    expect([await a.hears(PATH_RULE, a.call()), await a.hears(PATH_RULE, a.call())], 'the next two calls in the rule\'s scope').toEqual([true, false]);
    await reply(a.socket, a.prompt(`rule: ${TYPED_RULE}.`));
    const start = b.start();
    await spooledLate(root, start);
    await reply(b.socket, start);
    expect(await recorded(root, b.id, 'session.rules_delivered', 1), 'the set in the reply deep-hook did not wait for').toBe(1);
    expect([await b.hears(TYPED_RULE, b.prompt('Fix the header.')), await b.hears(TYPED_RULE, b.prompt('Then the footer.'))], 'the next two prompts').toEqual([true, false]);
  });
}, 60_000);

it('the rules in a start\'s reply deep-hook did not wait for go with the session\'s next prompt, once, and again after a compaction whose hook came late', async () => {
  await withHub(async (root, home) => {
    const [a, b] = [agent(root, home, '0d8f1f0e-0344-4000-8000-000000000004'), agent(root, home, '0d8f1f0e-0344-4000-8000-000000000005')];
    await reply(a.socket, a.start());
    await reply(a.socket, a.prompt(`rule: ${TYPED_RULE}.`));
    const unread = b.start();
    await reply(b.socket, unread);
    expect(await recorded(root, b.id, 'session.rules_delivered', 1), 'the set in the reply deep-hook did not wait for').toBe(1);
    await spooledLate(root, unread);
    expect([await b.hears(TYPED_RULE, b.prompt('Fix the header.')), await b.hears(TYPED_RULE, b.prompt('Then the footer.'))], 'the next two prompts').toEqual([true, false]);
    await spooledLate(root, b.start('compact'));
    expect([await b.hears(TYPED_RULE, b.prompt('Now the sidebar.')), await b.hears(TYPED_RULE, b.prompt('Then the tests.'))], 'the first two prompts after the compaction').toEqual([true, false]);
  });
}, 60_000);

it('a rule you typed goes with the session\'s next prompt, once, when the hook of the prompt that carried it left before the reply', async () => {
  await withHub(async (root, home) => {
    const [a, b] = [agent(root, home, '0d8f1f0e-0344-4000-8000-000000000006'), agent(root, home, '0d8f1f0e-0344-4000-8000-000000000007')];
    await reply(b.socket, b.start());
    await reply(a.socket, a.start());
    await reply(a.socket, a.prompt(`rule: ${TYPED_RULE}.`));
    await leftBeforeItsReply(b.socket, b.prompt('Fix the header.'), () => recorded(root, b.id, 'session.rules_delivered', 2));
    expect([await b.hears(TYPED_RULE, b.prompt('Then the footer.')), await b.hears(TYPED_RULE, b.prompt('Now the sidebar.'))], 'the next two prompts').toEqual([true, false]);
  }, { DEEP_HUB_TEST_LATE_REPLY: lateReply });
}, 60_000);

function rulesBeside(home: string, claude: string): void {
  const work = join(home, 'work');
  mkdirSync(work, { recursive: true });
  writeFileSync(join(work, 'AGENTS.md'), '- Never force-push\n');
  writeFileSync(join(work, 'CLAUDE.md'), claude);
  execFileSync('git', ['init', '-q', work]);
}

it('rules that CLAUDE.md brings in with an @ line are not sent to Claude Code a second time', async () => {
  await withHub(async (root, home) => {
    rulesBeside(home, '@AGENTS.md\n');
    const a = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000021');
    expect(await a.hears('Never force-push', a.start())).toBe(false);
  });
}, 60_000);

it('a hub restart sends a live session none of its rules again', async () => {
  await withHub(async (root, home, hub) => {
    rulesBeside(home, '# Shop\n');
    const a = agent(root, home, '0d8f1f0e-0344-4000-8000-000000000022');
    expect(await a.hears('Never force-push', a.start())).toBe(true);
    expect(await recorded(root, a.id, 'session.rules_delivered', 1)).toBe(1);
    await hub.restart();
    expect(await a.hears('Never force-push', a.prompt('Fix the cart total'))).toBe(false);
  });
}, 60_000);
