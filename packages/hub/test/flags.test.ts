// The flags a row shows beside its word (#2019): one reading of a session's facts gives its word and at most one flag,
// never a flag as its word; each flag reads only its own record facts.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord } from '@deepbuild/record';
import { verdictLine } from '@deepbuild/verdicts';
import { afterEach, expect, it, vi } from 'vitest';
import { Landing } from '../src/landing.js';
import { SessionFlags } from '../src/session-flags.js';
import { decide, repeatOf, sessionStates, type Call, type SessionFacts } from '../src/status.js';
import { watchWords } from '../src/watch.js';
import { ulid } from '../src/wire.js';

const NOW = 1_800_000_000_000;
const at = (log_pos: number, kind = 'tool.after') => ({ kind, ts: NOW - 60_000 + log_pos, log_pos });
const facts = (more: Partial<SessionFacts>): SessionFacts => ({ id: 's1', project_id: null, agent: 'claude-code', worktree: null, status: 'working', stopCause: null, last_seen: NOW - 1000, statusBy: at(1, 'user.ask'), ...more });
const failed = (n: number, command: string, signature: string, outcome = 'failed'): Call => ({ kind: 'shell', command, server: null, tool: null, args: null, outcome, exit_code: outcome === 'failed' ? 1 : 0, signature: outcome === 'failed' ? signature : null, at: at(n) });

afterEach(() => { delete process.env.DEEP_HUB_PLANT; });

it('three alike failures in one turn read working, flagged repeating with the command and the count', () => {
  const calls = [failed(4, 'pnpm test --filter api', 'sig:a'), failed(3, 'pnpm test --filter api', 'sig:a'), failed(2, 'pnpm test --filter api', 'sig:a')];
  const r = decide(facts({ calls }), NOW);
  expect([r.state, r.flag?.code, r.flag?.command, r.flag?.count]).toEqual(['working', 'repeating', 'pnpm test --filter api', 3]);
  expect(r.flag?.text).toBe('`pnpm test --filter api` failed 3 times in a row with the same error (exit 1)');
  expect(r.flag?.since).toBe(at(2).ts);
  // Two signatures, or a pass between, is no repeat; keyed on the command alone, the planted detector reads one.
  const mixed = [failed(4, 'pnpm test --filter api', 'sig:a'), failed(3, 'pnpm test --filter api', 'sig:b'), failed(2, 'pnpm test --filter api', 'sig:a')];
  expect(decide(facts({ calls: mixed }), NOW).flag).toBeUndefined();
  expect(repeatOf([failed(4, 'pnpm test --filter api', 'sig:a'), failed(3, 'pnpm test --filter api', 'sig:a', 'ok'), failed(2, 'pnpm test --filter api', 'sig:a')])?.count).toBe(1);
  process.env.DEEP_HUB_PLANT = 'repeat-by-command';
  expect(decide(facts({ calls: mixed }), NOW).flag?.code).toBe('repeating');
});

it('a usage limit and a process gone mid-turn read interrupted; a session nothing proves gone reads quiet with no flag', () => {
  const limited = decide(facts({ status: 'stuck', stopCause: 'rate_limited', stopped: at(9, 'agent.stop'), resets: NOW + 3_600_000, doing: { call: failed(8, 'pnpm build', 'sig:b'), at: at(8, 'tool.before') } }), NOW);
  expect([limited.state, limited.flag?.code]).toEqual(['stuck', 'interrupted']);
  expect([limited.flag?.doing, limited.flag?.until]).toEqual(['pnpm build', NOW + 3_600_000]);
  expect(limited.flag?.text).toMatch(/^a usage limit stopped it while it ran `pnpm build`; it can pick up at \d{4}-\d\d-\d\d \d\d:\d\d$/);
  expect(limited.flag?.fix, 'nothing to do for the person').toMatch(/^DeepBuild continues it at/);
  const fix = (more: Partial<SessionFacts>) => decide(facts({ status: 'stuck', stopCause: 'rate_limited', stopped: at(9, 'agent.stop'), resets: NOW + 3_600_000, ...more }), NOW).flag?.fix;
  expect(fix({ agent: 'codex' }), 'nothing can wake Codex').toMatch(/^Prompt it again at \d{4}-\d\d-\d\d \d\d:\d\d, when the limit resets\.$/);
  for (const cause of ['off', 'version', 'hooks'] as const) expect(fix({ watch: { cause, version: '2.1.400', at: at(2, 'holds.watch') } }), cause).toMatch(/^Prompt it again at/);
  expect(fix({ watch: { cause: 'checks', version: null, at: at(2, 'holds.watch') } }), 'its waiter still wakes it').toMatch(/^DeepBuild continues it at/);
  const gone = decide(facts({ gone: at(9, 'session.gone') }), NOW);
  expect([gone.state, gone.flag?.code, gone.flag?.text]).toEqual(['flagged', 'interrupted', 'its process exited mid-turn']);
  expect(gone.flag?.fix).toBe('Run `claude --resume s1` in its folder to pick up where it stopped.');
  expect(decide(facts({ agent: 'codex', gone: at(9, 'session.gone') }), NOW).flag?.fix).toContain('`codex resume s1`');
  expect(decide(facts({ agent: 'someone-elses', gone: at(9, 'session.gone') }), NOW).flag?.fix, 'no command is known').toBe('Resume it to pick up where it stopped.');
  const unread = decide(facts({ status: 'unknown', last_seen: NOW - 2 * 86_400_000 }), NOW);
  expect([unread.state, unread.flag]).toEqual(['quiet', undefined]);
});

it('a watch-only session whose FAIL no send-back reached never reads sent back; its line says watch-only, why and the fix', () => {
  const claim = { made: at(5, 'claim.made'), outcome: 'FAIL', judged: at(6, 'verdict.made'), round: 1, owner: null, evidence: null };
  const watch = { cause: 'version' as const, version: '2.1.400', at: at(2, 'holds.watch') };
  const held = decide(facts({ status: 'finished', claim, watch, stopped: at(7, 'agent.stop') }), NOW);
  expect([held.state, held.flag?.code, held.flag?.text]).toEqual(['finished', 'watch-only', 'it runs claude-code 2.1.400, not a version its facts cover']);
  expect(decide(facts({ status: 'finished', claim: { ...claim, sent: at(7, 'claim.sent_back') }, watch }), NOW).state).toBe('sent back');
  process.env.DEEP_HUB_PLANT = 'sent-back-without-hold';
  expect(decide(facts({ status: 'finished', claim, watch }), NOW).state).toBe('sent back');
  const line = verdictLine({ outcome: 'FAIL', requirements: [{ req: 'req:c#R1', outcome: 'FAIL', smallest: null, points_to: null }], round: 1, running: [], watch: { why: watchWords(watch, 'claude-code').short, unsent: true } });
  expect(line).toMatch(/^watch-only: 2\.1\.400 not in its facts · FAIL 0\/1 · next: you/);
  expect(line).not.toMatch(/sent back/);
});

it('an idle session with commits no remote branch holds is flagged; a working one is not', () => {
  const unpushed = { commits: 2, branch: 'fix/cart', at: at(9, 'commits.unpushed') };
  expect(decide(facts({ status: 'finished', stopped: at(8, 'agent.stop'), unpushed }), NOW).flag?.text).toBe('2 saved changes on fix/cart, not shared yet');
  expect(decide(facts({ unpushed }), NOW).flag).toBeUndefined();
});

it('retries read from the record show from the first, clear at the reply, and an older one read late changes nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-flags-'));
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  let ts = Date.now();
  const append = (writer: string, kind: string, data: Record<string, unknown>, when = ++ts) => record.append({ writer, actor: 'you', scope: 'you', session: 's1' }, { v: 1, id: ulid(when + Math.floor(Math.random() * 1000)), kind, ts: when, ...(writer === 'hook' ? { seq: `${BigInt(when) * 1_000_000n}` } : { subject: 'session:s1' }), data: data as never });
  const read = async () => (await sessionStates((q) => record.raw(q), ts + 1)).find((r) => r.id === 's1')!;
  try {
    await append('hook', 'user.ask', { msg: 0, text: 'fix the cart', tasks: [], from: 'person' });
    const first = ++ts;
    await append('core', 'model.call', { outcome: 'retry', attempt: 1, max: 10, cause: 'overloaded', at: first, record: 'r1' }, first);
    await append('core', 'model.call', { outcome: 'retry', attempt: 2, max: 10, cause: 'overloaded', at: ++ts, record: 'r2' }, ts);
    const retrying = await read();
    expect([retrying.state, retrying.flag?.code, retrying.flag?.text, retrying.flag?.cause, retrying.flag?.count, retrying.flag?.since]).toEqual(['working', 'retrying', 'its model call was refused, overloaded: retry 2 of 10', 'overloaded', 2, first]);
    process.env.DEEP_HUB_PLANT = 'retry-reads-working';
    expect((await read()).flag).toBeUndefined();
    delete process.env.DEEP_HUB_PLANT;
    await append('core', 'model.call', { outcome: 'reply', at: ++ts, record: 'r3' }, ts);
    expect((await read()).flag).toBeUndefined();
    await append('core', 'model.call', { outcome: 'retry', attempt: 3, max: 10, cause: 'overloaded', at: first + 1, record: 'r0' }, ++ts);
    expect((await read()).flag).toBeUndefined();
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('an agent closed after a usage limit stopped it is resumed by you; one still open is continued', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-flags-'));
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  let ts = Date.now();
  const append = (kind: string, data: Record<string, unknown>, v = 1) => record.append({ writer: 'hook', actor: 'you', scope: 'you', session: 's1', agent: 'claude-code' }, { v, id: ulid(++ts), kind, ts, seq: `${BigInt(ts) * 1_000_000n}`, subject: 'session:s1', data } as unknown as Parameters<typeof record.append>[1]);
  const fix = async () => (await sessionStates((q) => record.raw(q), ts + 1)).find((r) => r.id === 's1')!.flag?.fix;
  const start = { agent: 'claude-code', worktree: dir, branch: 'main', thread: 's1' };
  try {
    await append('session.start', start);
    await append('agent.stop', { turn: 1, did_work: true, claim: false, cause: 'plan_window_spent', plan_resets: ts + 3_600_000, usage: null, outcome: 'failed' }, 5);
    expect(await fix()).toMatch(/^DeepBuild continues it at/);
    await append('session.end', { reason: 'exit' });
    expect(await fix()).toBe('Run `claude --resume s1` in its folder to pick up where it stopped.');
    await append('session.start', start);
    expect(await fix()).toMatch(/^DeepBuild continues it at/);
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

const pushes: Record<string, (o: { flags: SessionFlags; shop: string; git: (cwd: string, ...args: string[]) => string }) => Promise<unknown>> = {
  'a landing round': async ({ flags, shop, git }) => { git(shop, 'push', '-q', 'origin', 'main'); flags.appended('landing.made', undefined); },
  "DeepBuild's own push": async ({ flags, shop, git }) => {
    const landing = new Landing({ repoOf: () => 'acme/shop', token: async () => undefined, sent: () => flags.unpushedAgain() } as unknown as ConstructorParameters<typeof Landing>[0]);
    expect(await landing.pushAndOpen(shop, { run: 'run:01', issue: 7, title: 'Save the totals', branch: 'main', head: git(shop, 'rev-parse', 'HEAD'), open: true }, undefined)).toBeUndefined();
  },
};
it.each(Object.entries(pushes))("%s takes the unpushed flag off a session whose commit it holds at once, not at the next minute's pass", async (_who, pushed) => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-flags-'));
  const [origin, shop] = [join(dir, 'origin.git'), join(dir, 'shop')];
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  let ts = Date.now() - 60_000;
  const connection = (writer: string, more: object) => ({ writer, actor: 'you', scope: 'you', ...more });
  const append = (writer: string, kind: string, data: Record<string, unknown>, v = 1) => record.append(connection(writer, { session: 's1', agent: 'claude-code' }), { v, id: ulid(++ts), kind, ts, ...(writer === 'hook' ? { seq: `${BigInt(ts) * 1_000_000n}` } : {}), subject: 'session:s1', data } as never);
  try {
    git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
    git(dir, 'init', '-q', '-b', 'main', shop);
    git(shop, 'remote', 'add', 'origin', origin);
    git(shop, 'commit', '-q', '--allow-empty', '-m', 'Save the totals');
    await append('hook', 'session.start', { agent: 'claude-code', worktree: shop, branch: 'main', thread: 's1' });
    await append('core', 'commit.made', { sha: git(shop, 'rev-parse', 'HEAD'), worktree: shop, branch: 'main' });
    await append('hook', 'agent.stop', { turn: 1, did_work: true, claim: true, cause: 'unknown', usage: null, outcome: 'finished' }, 5);
    const flags = new SessionFlags({ services: { record, now: Date.now }, state: () => ({}), mcp: () => ({}), events: { connection, append: (who: never, event: never) => record.append(who, event) }, schedule: {}, readCodexTrust: async () => undefined, wake: () => undefined } as never);
    const flag = async () => (await sessionStates((sql) => record.raw(sql), Date.now()))[0]!.flag?.code;
    await flags.unpushedAgain();
    expect(await flag()).toBe('unpushed');
    await pushed({ flags, shop, git });
    await vi.waitFor(async () => expect(await flag()).toBeUndefined(), { timeout: 10_000 });
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

it('the minute pass over a day of 4,000 ended sessions whose commits were pushed takes under 0.1 s of processor time, well inside the 2 s a prompt is held', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-flags-'));
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  let ts = Date.now() - 3_600_000;
  const append = (writer: string, session: string, kind: string, data: Record<string, unknown>) => record.append({ writer, actor: 'you', scope: 'you', session }, { v: 1, id: ulid(++ts), kind, ts, ...(writer === 'hook' ? { seq: `${BigInt(ts) * 1_000_000n}` } : { subject: `session:${session}` }), data: data as never });
  try {
    for (let i = 0; i < 4000; i++) {
      const session = `s${i}`;
      await append('hook', session, 'session.start', { agent: 'claude-code', worktree: dir, branch: 'churn', thread: session });
      await append('core', session, 'commit.made', { sha: i.toString(16).padStart(40, '0'), worktree: dir, branch: 'churn' });
      await append('core', session, 'commits.unpushed', { commits: 0, branch: 'churn', head: null });
      await append('core', session, 'session.attention', { state: 'finished' });
    }
    const flags = new SessionFlags({ services: { record, now: Date.now }, state: () => ({}), mcp: () => ({}), events: {}, schedule: {}, readCodexTrust: async () => undefined, wake: () => undefined } as never);
    const before = process.cpuUsage();
    await flags.unpushedAgain();
    const used = process.cpuUsage(before);
    expect((used.user + used.system) / 1000).toBeLessThan(100);
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);
