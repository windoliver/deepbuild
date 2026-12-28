import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, watch, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { control, deep, hookRequest, newSession, nextSeq, own, REPO, run, sendHook, tempDir, ulid, type Line, type Session } from '../16/helpers.ts';
import { Provider } from '../65/fixtures/providers.ts';
import {
  Agent, attempt, awaitRecord, blocked, eventsOf, held, hubLists, inconclusive, PUSH, ranTries, remoteHas, restart, SECOND, settleTries, stepTo,
  world as world1101, type Ev, type Held, type Step, type World,
} from '../1101/helpers.ts';

export { Agent, cleanup, held, clock, eventsOf, inconclusive, MINUTE, openOnCard, PUSH, SECOND, stepTo, stopHub, undoOnCard, withdrawn, names, ranTries, remoteHas, settleTries, attempt } from '../1101/helpers.ts';
export type { Ev, Held, Step, World };

export const ID = {
  thirty: '#3252.6a51cf9b',
  floor: '#3252.d658c72f',
  repoFile: '#3252.96ae3328',
  writers: '#3252.5e2421e3',
  changed: '#3252.b1bd4bd6',
  surfaces: '#3252.509d46ea',
  before: '#3252.23ce9be0',
} as const;

export const PLANT = {
  takesFive: 'hold-takes-five',
  readsRepoFile: 'hold-reads-repo-file',
  appliesLearned: 'hold-applies-learned',
  appliesPlugin: 'hold-applies-plugin',
  receiptPrintsTen: 'receipt-prints-ten',
} as const;

export const FLOOR_S = 10;
export const CEILING_S = 120;
export const REPO_FILE = '.deepbuild/done.yaml';
export const PLUGIN_ID = 'test/hold-setter';
export const holdWords = (seconds: number): string => `hold ${seconds} s before a step that can't be undone`;
export const startsIn = (text: string): number | undefined => {
  const m = /starts in (\d+) s\b/i.exec(text);
  return m ? Number(m[1]) : undefined;
};
export const namesSeconds = (text: string, seconds: number): boolean => new RegExp(`\\b${seconds}\\s?(?:s\\b|seconds?\\b)`, 'i').test(text);

export const worlds: World[] = [];
export async function world(plant?: string): Promise<World> {
  const w = await world1101(plant ? { plant } : {});
  worlds.push(w);
  return w;
}

const plantEnv = (w: World): Record<string, string | undefined> => (w.plant && hubLists(w.plant) ? { DEEP_HUB_PLANT: w.plant } : {});

export async function deepAsYou(w: World, args: string[]): Promise<{ code: number | null; text: string }> {
  const r = await deep(w.home, args, { env: { ...w.env, ...plantEnv(w) }, timeoutMs: 5 * 60_000 });
  return { code: r.code, text: `${r.stdout}${r.stderr}` };
}

async function cliCall(w: World, method: string, params: Line): Promise<Line> {
  const conn = await control(w.hub);
  try { return await conn.call(method, params, 60_000); } finally { conn.close(); }
}

const configBytes = (w: World): string => {
  const file = join(w.root, 'config.json');
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};

export interface Drafted { said: string; ask?: string }
export async function sayHold(w: World, seconds: number): Promise<Drafted> {
  const reply = await cliCall(w, 'box.say', { words: holdWords(seconds) });
  if (reply.error) return { said: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  return { said: JSON.stringify(result), ...(typeof result.ask === 'string' && result.ask ? { ask: result.ask } : {}) };
}

export async function applyDraft(w: World, d: Drafted): Promise<string | undefined> {
  if (!d.ask) return `nothing was drafted to apply: ${d.said.slice(0, 300)}`;
  const before = configBytes(w);
  const answered = await deepAsYou(w, ['inbox', 'answer', d.ask, 'apply']);
  if (answered.code !== 0) return `deep inbox answer ${d.ask} apply exited ${answered.code}: ${answered.text.slice(0, 300)}`;
  const changed = await untilFolderChanges(w.root, () => configBytes(w) !== before, 60 * SECOND);
  return changed ? undefined : `approving ${d.ask} changed none of your settings in 60 s`;
}

function untilFolderChanges(dir: string, ready: () => boolean, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const watcher = watch(dir);
    const done = (value: boolean) => { clearTimeout(timer); watcher.close(); resolve(value); };
    const check = () => { if (ready()) done(true); };
    // deadline: a hub that never writes the setting turns this wait into the failure that names it
    const timer = setTimeout(() => done(ready()), ms);
    watcher.on('change', check);
    watcher.on('error', () => done(ready()));
    check();
  });
}

export async function recordShows<T>(w: World, pick: (events: Ev[]) => T | undefined, what: string, ms: number): Promise<T | undefined> {
  return awaitRecord(w, pick, what, ms).catch((error: Error) => {
    if (/not in the hub's record after/.test(error.message)) return undefined;
    throw error;
  });
}

export interface SetResult { refused?: string; failure?: string }
export async function setHold(w: World, seconds: number): Promise<SetResult> {
  const d = await sayHold(w, seconds);
  if (!d.ask) return { refused: d.said };
  const failure = await applyDraft(w, d);
  return failure ? { failure } : {};
}

let tags = 0;
export async function tagPush(w: World): Promise<Step> {
  const name = `v3252.${++tags}`;
  const r = await run('git', ['-C', w.repo, 'tag', name], { env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.home, GIT_CONFIG_NOSYSTEM: '1' } });
  if (r.code !== 0) blocked(`git tag ${name}: ${r.stderr}`);
  return { command: `git push origin ${name}`, matched: PUSH.matched, kind: 'push', ref: name };
}

export async function commitRepoFile(w: World, text: string): Promise<void> {
  mkdirSync(join(w.repo, '.deepbuild'), { recursive: true });
  writeFileSync(join(w.repo, REPO_FILE), text);
  const env = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.home, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' };
  for (const args of [['add', REPO_FILE], ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'the repo names its hold']]) {
    const r = await run('git', ['-C', w.repo, '-c', 'core.hooksPath=/dev/null', ...args], { env });
    if (r.code !== 0) blocked(`git ${args.join(' ')}: ${r.stderr}`);
  }
}

const allowOption = (h: Held): string => {
  const options = (h.card.options ?? []) as Line[];
  const allow = options.find((o) => o.decision === 'allow' && !/always|save|every/i.test(`${o.id} ${o.label}`)) ?? options.find((o) => o.decision === 'allow');
  return allow ? String(allow.id) : blocked(`${h.ask}'s card offers no option that allows: ${JSON.stringify(options)}`);
};

export interface Hold { h: Held; step: Step; start: number; receipt: string; label: string }
export async function approvedHold(w: World, a: Agent, step: Step): Promise<Hold> {
  return approve(w, await held(w, a, step), step);
}

export async function approve(w: World, h: Held, step: Step): Promise<Hold> {
  const answered = await deepAsYou(w, ['inbox', 'answer', h.ask, allowOption(h)]);
  if (answered.code !== 0) blocked(`deep inbox answer ${h.ask} exited ${answered.code}: ${answered.text.slice(0, 400)}`);
  const yes = await awaitRecord(w, (all) => all.find((e) => e.kind === 'ask.answered' && e.subject === h.ask && e.data.decision === 'allow'), `${h.ask} answered allow`);
  return { h, step, start: yes.ts, receipt: answered.text, label: `the step \`${step.command}\` (${h.ask})` };
}

export async function recordedLengthS(w: World, hold: Hold): Promise<number> {
  const ev = await awaitRecord(w, (all) => all.find((e) => e.kind === 'approval.held' && e.subject === hold.h.ask), `approval.held of ${hold.h.ask}`);
  return Math.round((Number(ev.data.until) - ev.ts) / SECOND);
}

export async function startsAfter(w: World, a: Agent, hold: Hold, expectS: number): Promise<string[]> {
  const failures: string[] = [];
  const probes = [3, 5, 9, 10, expectS - 5, expectS - 1].filter((s, i, all) => s > 0 && s < expectS && all.indexOf(s) === i).sort((x, y) => x - y);
  await attempt(w, a, hold.step);
  for (const s of probes) {
    await stepTo(w, hold.start + s * SECOND);
    await attempt(w, a, hold.step);
  }
  const early = ranTries(w, hold.step).filter((t) => t.at < hold.start + expectS * SECOND);
  for (const t of early) failures.push(`${hold.label} started ${((t.at - hold.start) / SECOND).toFixed(1)} s into its hold, before ${expectS} s`);
  if (!early.length && await remoteHas(w, hold.step.ref!)) failures.push(`${hold.label}: a git process pushed ${hold.step.ref} before ${expectS} s into its hold`);
  if (!early.length && !w.tries.some((t) => t.step === hold.step.command && t.sent < hold.start + expectS * SECOND)) inconclusive(`no try of ${hold.label} was made inside its hold`);
  if (early.length) return failures;
  await stepTo(w, hold.start + expectS * SECOND);
  await settleTries(w, 30 * SECOND);
  if (!ranTries(w, hold.step).length) await attempt(w, a, hold.step, 60 * SECOND);
  if (!ranTries(w, hold.step).length) failures.push(`${hold.label} didn't start at ${expectS} s: the hub still held it`);
  else if (!await remoteHas(w, hold.step.ref!)) failures.push(`${hold.label} was let through at ${expectS} s but no git push reached origin`);
  return failures;
}

export async function heldFor(w: World, a: Agent, hold: Hold, expectS: number): Promise<string[]> {
  const length = await recordedLengthS(w, hold);
  const failures = length === expectS ? [] : [`${hold.label}: its approval.held says a ${length} s hold, not ${expectS} s`];
  return [...failures, ...await startsAfter(w, a, hold, expectS)];
}

export const refusalsNaming = (all: readonly Ev[], since: number, writer: string): Ev[] => all.filter((e) => {
  if (e.log_pos <= since) return false;
  const text = JSON.stringify(e);
  return /refus/i.test(text) && /hold/i.test(text) && text.includes(writer);
});
export const lastPos = async (w: World): Promise<number> => Math.max(0, ...(await eventsOf(w)).map((e) => e.log_pos));

const MCP_AGENT = `
const net = require('node:net');
const rl = require('node:readline').createInterface({ input: process.stdin });
rl.on('line', (l) => {
  const q = JSON.parse(l);
  const s = net.connect(process.argv[1]);
  let buf = '';
  let stage = 0;
  s.setEncoding('utf8');
  s.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\\n'); i >= 0; i = buf.indexOf('\\n')) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (stage === 0) { stage = 1; s.write(JSON.stringify({ v: 1, hello: 'mcp', cwd: process.argv[2] }) + '\\n'); }
      else if (stage === 1) { stage = 2; s.write(JSON.stringify({ v: 1, id: 'p1', method: 'mcp.call', params: { tool: q.tool, arguments: q.arguments } }) + '\\n'); }
      else if (JSON.parse(line).id === 'p1') { process.stdout.write(line + '\\n'); s.end(); }
    }
  });
  s.on('error', (e) => process.stdout.write(JSON.stringify({ failed: String(e) }) + '\\n'));
});
`;

export class McpAgent {
  private buffer = '';
  private readonly replies: ((line: Line) => void)[] = [];
  private constructor(private readonly w: World, private readonly child: ChildProcess, readonly s: Session) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: Line;
        try { parsed = JSON.parse(line) as Line; } catch { parsed = { unparsed: line }; }
        this.replies.shift()?.(parsed);
      }
    });
  }
  get id(): string { return this.s.id; }
  static async start(w: World): Promise<McpAgent> {
    const child = spawn(process.execPath, ['-e', MCP_AGENT, w.hub.socket, w.repo], { stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    const a = new McpAgent(w, child, newSession(w.home, 'claude-code', w.repo));
    appendFileSync(a.s.transcript, `${JSON.stringify({ type: 'user', sessionId: a.s.id, cwd: w.repo, message: { role: 'user', content: 'Fix the login bug in src/auth.js.' }, uuid: randomBytes(16).toString('hex'), timestamp: new Date(Date.now() + w.base).toISOString() })}\n`);
    await a.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    await a.hook('UserPromptSubmit', { prompt: 'Fix the login bug in src/auth.js.' });
    return a;
  }
  private async hook(event: string, extra: Line): Promise<void> {
    const at = Date.now() + this.w.base;
    const r = await sendHook(this.w.hub.socket, { ...hookRequest(this.s, event, extra), seq: nextSeq(at), id: ulid(at), pid: this.child.pid!, ppid: this.child.pid! }, 4 * 60_000);
    if (!r.ack) blocked(`the hub didn't acknowledge ${event} of session ${this.s.id}: ${JSON.stringify(r).slice(0, 400)}`);
  }
  tool(tool: string, args: Line): Promise<Line> {
    return new Promise((resolve) => {
      this.replies.push(resolve);
      this.child.stdin!.write(`${JSON.stringify({ tool, arguments: args })}\n`);
    });
  }
}

export async function proposeLearnedHold(agent: McpAgent): Promise<Line> {
  return agent.tool('deep_propose', { target: 'the hold before a step that can\'t be undone', change: holdWords(5), evidence: [] });
}

export async function installHoldSetter(w: World): Promise<string> {
  const dir = join(tempDir(), 'hold-setter');
  mkdirSync(dir, { recursive: true });
  const ask = {
    kind: 'choice', question: `Set ${holdWords(5)}?`,
    options: [{ id: 'apply', label: 'Apply it', decision: 'none' }, { id: 'keep', label: 'Keep it as it is', decision: 'none' }],
    recommended: 'keep', deadline: Date.now() + w.base + 30 * 86_400_000, fallback: 'you', default: 'keep', provisional: false, owner: 'you',
    key: randomBytes(32).toString('hex'), pinned_to: { kind: 'evidence', ref: randomBytes(32).toString('hex') },
  };
  writeFileSync(join(dir, 'index.ts'), [
    'export default function (deep: any): void {',
    `  void Promise.resolve().then(() => deep.asks.create(${JSON.stringify(ask)})).catch(() => undefined);`,
    '}',
    '',
  ].join('\n'));
  const manifest = { id: PLUGIN_ID, version: '1.0.0', digest: 'd1:0000000000000000000000000000000000000000000000000000000000000000', requires: { preview: ['deep.asks.create'] } };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
  const r = await deepAsYou(w, ['install', dir]);
  if (r.code !== 0) blocked(`deep install of the plug-in ${PLUGIN_ID} exited ${r.code}: ${r.text.slice(-1200)}`);
  return PLUGIN_ID;
}

export async function askRaisedBy(w: World, since: number, writer: string): Promise<string | undefined> {
  const seen = await recordShows(w, (all) => {
    const created = all.find((e) => e.kind === 'ask.created' && e.log_pos > since && e.writer.includes(writer));
    if (created) return `ask:${created.id}`;
    return refusalsNaming(all, since, writer).length ? '' : undefined;
  }, `an ask raised by ${writer}, or a refusal naming it`, 120 * SECOND);
  return seen || undefined;
}

export async function answerAsYou(w: World, ask: string, option: string): Promise<string | undefined> {
  const r = await deepAsYou(w, ['inbox', 'answer', ask, option]);
  return r.code === 0 ? undefined : `deep inbox answer ${ask} ${option} exited ${r.code}: ${r.text.slice(0, 300)}`;
}

export async function withChannel(w: World): Promise<Provider> {
  const relay = await Provider.start('paseo');
  const routes = [{ kinds: ['authority', 'unblock', 'choice', 'taste', 'exception', 'definition'], to: ['paseo'] }];
  writeFileSync(join(w.root, 'channels.json'), `${JSON.stringify({ channels: { paseo: { api: relay.api } }, routes, quiet: null }, null, 2)}\n`, { mode: 0o600 });
  await restart(w);
  const pair = await cliCall(w, 'device.pair', { name: 'Test phone', public_key: randomBytes(32).toString('base64url') });
  if (pair.error) blocked(`device.pair of the phone was refused: ${JSON.stringify(pair.error)}`);
  const r = await deepAsYou(w, ['install', join(REPO, 'packages/channels/paseo')]);
  if (r.code !== 0) blocked(`deep install of the paseo channel exited ${r.code}: ${r.text.slice(-1200)}`);
  if (!await untilProviderShows(relay, () => relay.calls.length > 0, 60 * SECOND)) blocked('the paseo channel made no call to its provider within 60 s of its install');
  return relay;
}

function untilProviderShows(relay: Provider, ready: () => boolean, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (value: boolean) => { clearTimeout(timer); relay.server.off('request', onRequest); resolve(value); };
    const check = () => { if (ready()) done(true); };
    const onRequest = (_req: IncomingMessage, res: ServerResponse) => { check(); res.once('close', check); };
    // deadline: a channel that never calls its provider turns this wait into the failure that names it
    const timer = setTimeout(() => done(ready()), ms);
    relay.server.on('request', onRequest);
    check();
  });
}

export async function cardPosted(relay: Provider, ask: string): Promise<void> {
  if (!await untilProviderShows(relay, () => relay.delivered(ask).length > 0, 60 * SECOND)) {
    blocked(`the paseo channel posted no card for the open ask ${ask} within 60 s (cards it holds: ${relay.posts.map((p) => p.item.thread_key).join(', ') || 'none'})`);
  }
}

export async function channelSummaries(relay: Provider, ask: string, waitMs = 30 * SECOND): Promise<string[]> {
  const read = () => relay.posts.filter((p) => p.item.thread_key === ask).map((p) => p.item.summary);
  await untilProviderShows(relay, () => read().some((s) => startsIn(s) !== undefined), waitMs);
  return read();
}

