import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { transcriptReaders } from '../../../packages/adapters/src/index.ts';
import { fixtures, type JsonValue } from '../../../packages/contracts/src/index.ts';
import { openEvidenceStore, type Evidence, type EvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openRecord, openTrust, type Connection, type RecordStore } from '../../../packages/record/src/index.ts';
import { openWiki } from '../../../packages/wiki/src/index.ts';
import { childEnv, hookRequest, newSession, own, startHub, type Session } from '../16/helpers.ts';
import { cleanup as cleanup1337, connectAs, git, joinBob, NODE, REPO, settled, stopHub, work, world as world1337, type Line, type World as World1337 } from '../1337/helpers.ts';
import { ulidAt } from '../62/helpers.ts';

export type { Line };
export const CLI = join(REPO, 'packages/cli/dist/main.js');
const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
export const OWNER = 'you';

export interface World extends World1337 {
  bobPerson: string;
  bobToken: string;
  project: string;
  root: string;
  page: string;
}

const servers: Server[] = [];
const agents = new Set<ChildProcess>();
export async function cleanup(): Promise<void> {
  for (const a of agents) a.kill();
  agents.clear();
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((resolve) => { s.close(() => resolve()); s.closeAllConnections(); })));
  await cleanup1337();
}

async function notFoundForge(): Promise<string> {
  const forge = createServer((_req, res) => { res.writeHead(404, { 'content-type': 'application/json' }).end('{"message":"Not Found"}'); });
  servers.push(forge);
  await new Promise<void>((resolve) => forge.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(forge.address() as { port: number }).port}`;
}

export async function twoPeople(): Promise<World> {
  const base = await world1337();
  const bob = await joinBob(base);
  const first = await work(base, { home: base.maya, cwd: base.repos.shop, events: ['SessionStart'] });
  const read = await settled(base, first.sent.map((s) => s.id));
  const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
  const row = read.sessions.find((s) => letters(String(s.id)) === letters(first.session.id));
  const project = typeof row?.project_id === 'string' ? row.project_id : '';
  if (!project) throw Error(`BLOCKED: the hub recorded no project for maya's session in her clone of acme/shop (${first.session.id})`);
  const root = join(base.maya, '.deepbuild');
  return Object.assign(base, { bobPerson: bob.person, bobToken: bob.token, project, root, page: join(root, 'wiki', 'repos', `${project.toLowerCase()}.md`) });
}

export async function restart(w: World): Promise<void> {
  await stopHub(w.hub);
  const forge = await notFoundForge();
  w.hub = await startHub({
    home: w.maya,
    env: {
      PATH: `${join(w.dir, 'bin')}:${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
      DEEP_HUB_TEST_FORGE: forge,
      DEEP_HUB_TEST_CONFIRM: join(w.dir, 'confirm'),
      GH_TOKEN: undefined, GITHUB_TOKEN: undefined,
    },
  // deadline: a hub that never says it is ready fails the test instead of hanging it
  }, 60_000) as unknown as World['hub'];
}

export interface Msg { id: string; from: 'you' | 'agent' | 'bash'; text: string; command?: string }
function transcriptOf(session: string, cwd: string, messages: readonly Msg[]): string {
  const lines: JsonValue[] = [];
  for (const m of messages) {
    if (m.from === 'you') lines.push({ type: 'user', uuid: m.id, sessionId: session, cwd, message: { role: 'user', content: m.text } });
    else if (m.from === 'agent') lines.push({ type: 'assistant', uuid: m.id, sessionId: session, cwd, message: { role: 'assistant', content: [{ type: 'text', text: m.text }] } });
    else {
      const call = `toolu${m.id}`;
      lines.push({ type: 'assistant', uuid: `${m.id}call`, sessionId: session, cwd, message: { role: 'assistant', content: [{ type: 'tool_use', id: call, name: 'Bash', input: { command: m.command ?? 'git commit -m wip' } }] } });
      lines.push({ type: 'user', uuid: m.id, sessionId: session, cwd, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: m.text }] } });
    }
  }
  return lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
}

export type Person = 'maya' | 'bob';
export interface Seeding {
  record: RecordStore;
  store: EvidenceStore;
  now(): number;
  session(who: Person, messages: readonly Msg[], o?: { shared?: boolean }): Promise<string>;
  checkResult(output: string, check: string): Promise<string>;
  repoFile(path: string, text: string): Promise<string>;
  learn(c: Claim): Promise<void>;
}
export interface Source { at?: string; repo?: string; path?: string; commit?: string; quote: string }
export interface Claim { id: string; text: string; sources: Source[]; supersedes?: boolean }
export const said = (session: string, message: string): string => `session:${session}#${message}`;
export const handleOf = (w: World, id: string): string => `wiki:repos/${w.project.toLowerCase()}#${id}`;

export async function seed(w: World, fill: (s: Seeding) => Promise<void>): Promise<void> {
  await stopHub(w.hub);
  let last = 0;
  const now = (): number => (last = Math.max(Date.now(), last + 1));
  const store = await openEvidenceStore({ root: join(w.root, 'evidence'), now });
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now, evidence: store, readers: transcriptReaders });
  const personOf = (who: Person): string => (who === 'maya' ? OWNER : w.bobPerson);
  const personal = (actor: string): string => (actor === OWNER ? OWNER : `person:${actor}`);
  const put = async (text: string, kind: string): Promise<string> => {
    const r = await store.connect({ role: 'deepbuild', via: 'capture' }).put({ bytes: new Uint8Array(Buffer.from(text, 'utf8')), kind, source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
    expect(r.status, 'the evidence store keeps the text').toBe('stored');
    return (r as { evidence: Evidence }).evidence.sha256;
  };
  const trust = await openTrust({ record, now });
  for (const folder of [w.repos.shop, w.repos.bobShop]) await trust.answer({ writer: 'app', actor: OWNER, scope: OWNER }, folder, true);
  const wiki = await openWiki({ record: record as never, folder: join(w.root, 'wiki'), now });
  const s: Seeding = {
    record, store, now,
    async session(who, messages, o = {}) {
      const actor = personOf(who);
      const cwd = who === 'maya' ? w.repos.shop : w.repos.bobShop;
      const at = now();
      const id = ulidAt(at);
      const hook: Connection = { writer: 'hook', actor, scope: `repo:${w.project}`, session: id, project: w.project, agent: 'claude-code' };
      await record.append(hook, { v: 1, id: ulidAt(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: cwd, branch: 'main', thread: id } });
      const sha = await put(transcriptOf(id, cwd, messages), 'transcript');
      const t = now();
      await record.append({ writer: 'app', actor, scope: o.shared ? `repo:${w.project}` : personal(actor) }, { v: 1, id: ulidAt(t), kind: 'transcript.archived', ts: t, data: { session: `session:${id}`, evidence: sha } });
      return id;
    },
    async checkResult(output, check) {
      const kept = await record.keep({ writer: 'core', actor: OWNER, scope: `repo:${w.project}`, project: w.project }, { bytes: new Uint8Array(Buffer.from(output, 'utf8')), kind: 'run.output', source: check });
      const sha = kept.replace(/^ev:/, '');
      const fx = structuredClone(fixtures('run.finished@1')[0]) as { data: Record<string, JsonValue> };
      const at = now();
      await record.append({ writer: 'app', actor: OWNER, scope: `repo:${w.project}`, project: w.project }, {
        v: 1, id: ulidAt(at), kind: 'run.finished', ts: at,
        data: { ...fx.data, run: `run:${ulidAt(at)}`, outcome: 'passed', tests_run: 1, passed: 1, evidence: [sha], check, assertion: null, expected: null, actual: null, points_to: null, findings: [] } as JsonValue,
      });
      return `ev:${sha}`;
    },
    async repoFile(path, text) {
      mkdirSync(dirname(join(w.repos.shop, path)), { recursive: true });
      writeFileSync(join(w.repos.shop, path), text);
      git(w.repos.shop, 'add', '-A');
      git(w.repos.shop, 'commit', '-q', '-m', `add ${path}`);
      return git(w.repos.shop, 'rev-parse', 'HEAD').trim();
    },
    async learn(c) {
      const handle = handleOf(w, c.id);
      const sources = c.sources.map((x) => (x.at ? { at: x.at, quote: x.quote } : { repo: x.repo!, path: x.path!, commit: x.commit!, quote: x.quote }));
      const learned = await wiki.learn([{ page: `repos/${w.project.toLowerCase()}`, id: c.id, text: c.text, sources, scope: `repo:${w.project}`, ...(c.supersedes ? { supersedes: handle } : {}) }]);
      expect(learned.dropped.filter((d) => d.claim === handle), `the wiki's learn path takes ${handle} ("${c.text}")`).toEqual([]);
    },
  };
  try {
    await fill(s);
  } finally {
    await record.close();
  }
  await restart(w);
  mkdirSync(join(w.bob, '.deepbuild'), { recursive: true });
  writeFileSync(join(w.bob, '.deepbuild', 'config.json'), `${JSON.stringify({ hub: { address: `unix:${w.hub.socket}` } })}\n`);
}

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    const t = value.trim();
    if (t.startsWith('{') || t.startsWith('[')) {
      try { return strings(JSON.parse(t), out); } catch { out.push(value); return out; }
    }
    out.push(value);
  } else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) strings(v, out);
  return out;
}

export async function startReply(w: World, who: Person): Promise<string> {
  const r = await work(w, who === 'maya'
    ? { home: w.maya, cwd: w.repos.shop, events: ['SessionStart'] }
    : { home: w.bob, cwd: w.repos.bobShop, token: w.bobToken, events: ['SessionStart'] });
  const sent = r.sent[0]!;
  if (!sent.ack) throw Error(`BLOCKED: the hub didn't acknowledge ${who}'s SessionStart: ${JSON.stringify(sent.lines).slice(0, 1500)}`);
  return strings(sent.lines.filter((l) => !('ack' in l))).join('\n');
}

export function inferredMark(reply: string, claim: string): boolean {
  const at = reply.indexOf(claim);
  if (at < 0) return false;
  const lineStart = reply.lastIndexOf('\n', at) + 1;
  const lineEnd = reply.indexOf('\n', at);
  const line = reply.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
  return /inferred/i.test(line) || /inferred/i.test(reply.slice(0, lineStart));
}

export const pageText = (w: World): string => (existsSync(w.page) ? readFileSync(w.page, 'utf8') : '');

export function pageLine(w: World, claim: string): string | undefined {
  return pageText(w).split('\n').find((l) => l.includes(claim));
}

class BobAgent {
  private n = 0;
  private readonly pending = new Map<number, (line: Line) => void>();
  private rpc = 0;
  constructor(private readonly child: ChildProcess) {
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, i)) as Line;
        buffer = buffer.slice(i + 1);
        this.pending.get(line.n as number)?.(line);
      }
    });
  }
  send(command: Line, timeoutMs = 90_000): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      // deadline: an agent stand-in that never answers fails the test instead of hanging it
      const timer = setTimeout(() => { this.pending.delete(n); reject(Error(`the agent stand-in gave no answer to ${String(command.op)} in ${timeoutMs} ms`)); }, timeoutMs);
      this.pending.set(n, (line) => {
        clearTimeout(timer);
        this.pending.delete(n);
        if (line.failed) reject(Error(`the agent stand-in failed ${String(command.op)}: ${String(line.failed)}`));
        else resolve(line);
      });
      this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
  async rpcCall(method: string, params: Line): Promise<Line> {
    const r = await this.send({ op: 'mcp', argv: [NODE, CLI, 'mcp'], line: { jsonrpc: '2.0', id: `${method}#${++this.rpc}`, method, params } });
    own(r.pid as number);
    return r.reply as Line;
  }
  async notify(method: string): Promise<void> {
    await this.send({ op: 'mcp', argv: [NODE, CLI, 'mcp'], line: { jsonrpc: '2.0', method, params: {} } });
  }
}

export async function bobSearch(w: World, query: string): Promise<{ hits: Line[]; raw: string }> {
  const child = spawn(NODE, [AGENT], { cwd: w.repos.bobShop, env: childEnv(w.bob), stdio: ['pipe', 'pipe', 'inherit'] });
  own(child.pid);
  agents.add(child);
  const agent = new BobAgent(child);
  try {
    const session: Session = newSession(w.bob, 'claude-code', w.repos.bobShop);
    for (const event of ['SessionStart', 'UserPromptSubmit', 'PreToolUse']) {
      const r = await agent.send({ op: 'hook', address: w.hub.socket, request: hookRequest(session, event), token: w.bobToken, cwd: w.repos.bobShop });
      if (!(r.lines as string[]).some((l) => /"ack"/.test(l))) throw Error(`BLOCKED: the hub didn't acknowledge bob's ${event}: ${JSON.stringify(r).slice(0, 1500)}`);
    }
    const init = await agent.rpcCall('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-3398', version: '0' } });
    if (!init.result) throw Error(`BLOCKED: bob's deep mcp refused initialize: ${JSON.stringify(init)}`);
    await agent.notify('notifications/initialized');
    const reply = await agent.rpcCall('tools/call', { name: 'deep_search', arguments: { query } });
    const result = (reply.result ?? {}) as Line;
    const text = Array.isArray(result.content) ? (result.content as Line[]).find((c) => c?.type === 'text')?.text : undefined;
    let value: Line | undefined = result.structuredContent as Line | undefined;
    if (!value && typeof text === 'string') { try { value = JSON.parse(text) as Line; } catch { value = undefined; } }
    expect(reply.error === undefined && result.isError !== true && Array.isArray(value?.hits), `bob's deep_search "${query}" answers with hits: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
    return { hits: value!.hits as Line[], raw: JSON.stringify(reply) };
  } finally {
    try { await agent.send({ op: 'exit' }, 3000); } catch { child.kill(); }
    agents.delete(child);
  }
}

export async function claimsListOf(w: World, token: string): Promise<Line> {
  const conn = await connectAs(w, token);
  try {
    // deadline: a hub that never answers the list fails the test instead of hanging it
    return await conn.call('memory.list', {}, 30_000);
  } finally {
    conn.close();
  }
}
