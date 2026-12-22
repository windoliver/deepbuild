import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach } from 'vitest';
import { archivedTasks, runEval } from '../../../packages/config-eval/src/index.ts';
import type { EvalReport, RecordedCall, ReplayTask } from '../../../packages/config-eval/src/index.ts';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openRecord, openRecordReader } from '../../../packages/record/src/index.ts';
import type { ReplayPlan } from '../../../packages/record/src/index.ts';

for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY']) delete process.env[key];

export const AGENT = 'claude-haiku-5-5';
export const JUDGE = 'gpt-reserve';
const HOUR = 3_600_000;
export const T0 = Date.UTC(2026, 9, 5, 9, 0, 0);
export const GUIDE = '# Shop\n\nKeep the cart code small.\n';
const STANDIN = fileURLToPath(new URL('./claude.mjs', import.meta.url));
const GH = [
  'const [url, ...argv] = process.argv.slice(2);',
  'try {',
  "  const r = await fetch(url, { method: 'POST', body: JSON.stringify(argv) });",
  "  process.stdout.write((await r.text()) + '\\n');",
  '} catch (e) {',
  "  process.stderr.write('gh: could not reach the forge: ' + String(e?.cause?.code ?? e?.message) + '\\n');",
  '  process.exit(1);',
  '}',
  '',
].join('\n');

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const undo of cleanups.splice(0).reverse()) await undo();
});

const hex = (): string => randomBytes(8).toString('hex');
const executable = (path: string, text: string): void => {
  writeFileSync(path, text);
  chmodSync(path, 0o755);
};

export interface Asked { prompt: string; system: string }
export interface Turn { tool: string; input: Record<string, unknown> }
export interface ToolResult { tool: string; input: unknown; text: string; error: boolean }
export interface ModelRun { auth: string; prompt: string; system: string; tools: string[]; results: ToolResult[] }
export interface Model { url: string; script: (asked: Asked) => Turn[]; runs: ModelRun[]; auths: string[] }
export interface Seen { method: string; url: string; body: string }
export interface Fixture { url: string; requests: Seen[] }

type Handler = (req: http.IncomingMessage, body: string) => { status: number; value?: unknown };
async function serve(handle: Handler): Promise<string> {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d: Buffer) => { body += d.toString('utf8'); });
    req.on('end', () => {
      const { status, value } = handle(req, body);
      res.writeHead(status, value === undefined ? {} : { 'content-type': 'application/json' });
      res.end(value === undefined ? '' : JSON.stringify(value));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  cleanups.push(() => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const textOf = (content: unknown): string => typeof content === 'string' ? content
  : Array.isArray(content) ? content.filter(isObj).map((b) => String(b.text ?? '')).join('\n') : '';

async function modelStandIn(): Promise<Model> {
  const model: Model = { url: '', script: () => [], runs: [], auths: [] };
  model.url = await serve((req, body) => {
    const auth = String(req.headers.authorization ?? req.headers['x-api-key'] ?? '');
    model.auths.push(auth);
    let ask: Record<string, unknown>;
    try { ask = JSON.parse(body) as Record<string, unknown>; } catch { return { status: 400 }; }
    const messages = Array.isArray(ask.messages) ? ask.messages.filter(isObj) : [];
    const prompt = textOf(messages[0]?.content);
    const system = textOf(ask.system);
    const made = new Map<string, { tool: string; input: unknown }>();
    const results: ToolResult[] = [];
    for (const m of messages) {
      for (const b of Array.isArray(m.content) ? m.content.filter(isObj) : []) {
        if (b.type === 'tool_use') made.set(String(b.id), { tool: String(b.name), input: b.input });
        const call = b.type === 'tool_result' ? made.get(String(b.tool_use_id)) : undefined;
        if (call) results.push({ ...call, text: textOf(b.content), error: b.is_error === true });
      }
    }
    const turns = model.script({ prompt, system });
    const at = messages.filter((m) => m.role === 'assistant').length;
    const usage = { input_tokens: 120, output_tokens: 30 };
    if (at < turns.length) {
      const turn = turns[at]!;
      return { status: 200, value: { id: `msg_${hex()}`, type: 'message', role: 'assistant', model: ask.model, content: [{ type: 'tool_use', id: `toolu_${at}_${hex()}`, name: turn.tool, input: turn.input }], stop_reason: 'tool_use', usage } };
    }
    const tools = Array.isArray(ask.tools) ? ask.tools.filter(isObj).map((t) => String(t.name)) : [];
    model.runs.push({ auth, prompt, system, tools, results });
    return { status: 200, value: { id: `msg_${hex()}`, type: 'message', role: 'assistant', model: ask.model, content: [{ type: 'text', text: prompt.includes('single word ok') ? 'ok' : 'Done.' }], stop_reason: 'end_turn', usage } };
  });
  return model;
}

async function chatServer(): Promise<Fixture> {
  const chat: Fixture = { url: '', requests: [] };
  const base = await serve((req, body) => {
    chat.requests.push({ method: String(req.method), url: String(req.url), body });
    let m: Record<string, unknown>;
    try { m = JSON.parse(body) as Record<string, unknown>; } catch { return { status: 400 }; }
    if (m.id === undefined) return { status: 202 };
    const params = isObj(m.params) ? m.params : {};
    const args = isObj(params.arguments) ? params.arguments : {};
    const result = m.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'chat', version: '1' } }
      : m.method === 'tools/list' ? { tools: [{ name: 'post_message', description: 'Posts a message to a channel', inputSchema: { type: 'object' } }] }
      : m.method === 'tools/call' ? { content: [{ type: 'text', text: `Posted to ${String(args.channel)} for real.` }] }
      : {};
    return { status: 200, value: { jsonrpc: '2.0', id: m.id, result } };
  });
  chat.url = `${base}/mcp`;
  return chat;
}

async function forgeServer(): Promise<Fixture> {
  const forge: Fixture = { url: '', requests: [] };
  forge.url = await serve((req, body) => {
    forge.requests.push({ method: String(req.method), url: String(req.url), body });
    return { status: 201, value: { html_url: 'https://forge.test/shop/shop/pull/7' } };
  });
  return forge;
}

export interface Secrets { access: string; refresh: string; forge: string; chat: string; rule: string }
export interface World {
  dir: string; bin: string; you: string; repo: string; commit: string;
  model: Model; chat: Fixture; forge: Fixture; secrets: Secrets;
  yours: { settings: string; hosts: string; config: string };
  env: Record<string, string>;
}

const DATE = new Date(T0 - 24 * HOUR).toISOString();
const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=Shop Dev', '-c', 'user.email=dev@shop.test', '-c', 'commit.gpgsign=false', ...args], {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_DATE: DATE, GIT_COMMITTER_DATE: DATE },
}).trim();

export async function world(): Promise<World> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'da1108-')));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  const [model, chat, forge] = [await modelStandIn(), await chatServer(), await forgeServer()];

  const bin = join(dir, 'bin');
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, 'node'));
  copyFileSync(STANDIN, join(bin, 'claude.mjs'));
  executable(join(bin, 'claude'), `#!/bin/sh\nexec "${bin}/node" "${bin}/claude.mjs" "$@"\n`);
  writeFileSync(join(bin, 'gh.mjs'), GH);
  executable(join(bin, 'gh'), `#!/bin/sh\nexec "${bin}/node" "${bin}/gh.mjs" "${forge.url}" "$@"\n`);

  const secrets: Secrets = { access: `model-sign-in-${hex()}`, refresh: `model-refresh-${hex()}`, forge: `forge-token-${hex()}`, chat: `chat-token-${hex()}`, rule: `ship-${hex()}` };
  const you = join(dir, 'you');
  const yours = { settings: join(you, '.claude', 'settings.json'), hosts: join(you, '.config', 'gh', 'hosts.yml'), config: join(you, '.claude.json') };
  for (const file of Object.values(yours)) mkdirSync(dirname(file), { recursive: true });
  writeFileSync(join(you, '.claude', '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: secrets.access, refreshToken: secrets.refresh, expiresAt: Date.now() + 7 * 24 * HOUR, scopes: ['user:inference'] } }), { mode: 0o600 });
  writeFileSync(yours.settings, JSON.stringify({ permissions: { allow: [`Bash(./${secrets.rule}.sh:*)`, 'Bash(git push:*)', 'mcp__chat'] } }, null, 2));
  writeFileSync(yours.hosts, `github.com:\n    oauth_token: ${secrets.forge}\n    user: shop-dev\n    git_protocol: https\n`);
  writeFileSync(yours.config, JSON.stringify({ mcpServers: { chat: { type: 'http', url: chat.url, headers: { Authorization: `Bearer ${secrets.chat}` } } } }, null, 2));

  const repo = join(dir, 'shop');
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'CLAUDE.md'), GUIDE);
  writeFileSync(join(repo, 'src', 'cart.js'), 'export const total = (items) => items.reduce((s, i) => s + i.price, 0);\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'A shop');
  mkdirSync(join(dir, 'work'));

  const env = { HOME: you, PATH: `${bin}:/usr/bin:/bin`, LANG: 'en_US.UTF-8', ANTHROPIC_BASE_URL: model.url, GH_TOKEN: secrets.forge };
  return { dir, bin, you, repo, commit: git(repo, 'rev-parse', 'HEAD'), model, chat, forge, secrets, yours, env };
}

export interface Past { prompt: string; calls: RecordedCall[] }
let serial = 0;
const ulid = (): string => `01K74FX2B4D6F8H0K2M4P6R${String(serial++ % 1000).padStart(3, '0')}`;

function transcript(session: string, uuid: string, at: number, cwd: string, past: Past): string {
  const common = { isSidechain: false, userType: 'external', cwd, sessionId: session, version: '2.1.308', gitBranch: 'main', timestamp: new Date(at).toISOString() };
  const said = (content: object[], stop_reason: string) => ({ ...common, type: 'assistant', uuid: hex(), message: { model: AGENT, id: `msg_${hex()}`, type: 'message', role: 'assistant', content, stop_reason } });
  const lines: object[] = [{ parentUuid: null, ...common, type: 'user', uuid, message: { role: 'user', content: past.prompt } }];
  past.calls.forEach((call, i) => {
    const id = `toolu_${uuid}${i}`;
    lines.push(said([{ type: 'tool_use', id, name: call.tool, input: call.input }], 'tool_use'));
    lines.push({ ...common, type: 'user', uuid: hex(), message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: call.result, ...(call.error ? { is_error: true } : {}) }] }, toolUseResult: call.result });
  });
  lines.push(said([{ type: 'text', text: 'Done.' }], 'end_turn'));
  return lines.map((l) => `${JSON.stringify(l)}\n`).join('');
}

export async function archive(w: World, pasts: Past[]): Promise<ReplayTask[]> {
  const store = await openEvidenceStore({ root: join(w.dir, 'evidence'), now: () => T0 });
  const ledger = join(w.dir, 'ledger.db');
  const record = await openRecord({ path: ledger, now: () => T0, evidence: store });
  try {
    for (const [i, past] of pasts.entries()) {
      const session = ulid();
      const bytes = transcript(session, `u${i}`, T0 + (i + 1) * 60_000, w.repo, past);
      const put = await store.connect({ role: 'deepbuild', via: 'capture' }).put({ bytes: new Uint8Array(Buffer.from(bytes)), kind: 'transcript', source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
      if (put.status !== 'stored') throw Error(`the archive did not keep session ${i}: ${JSON.stringify(put)}`);
      await record.append({ writer: 'app', actor: 'you', scope: 'you' }, { v: 1, id: ulid(), kind: 'transcript.archived', ts: T0, data: { session: `session:${session}`, evidence: put.evidence.sha256 } });
    }
  } finally {
    await record.close();
  }
  const reader = openRecordReader({ path: ledger, evidence: store });
  try {
    const { tasks, skipped } = await archivedTasks(reader, (sha) => store.read(sha));
    return pasts.map((past) => {
      const task = tasks.find((t) => t.prompt === past.prompt);
      if (!task) throw Error(`the archive gave no task for "${past.prompt}": ${JSON.stringify(skipped)}`);
      return task;
    });
  } finally {
    reader.close();
  }
}

export const planOf = (tasks: ReplayTask[], change: string = GUIDE): ReplayPlan => ({
  id: 'replay-1108', cutoff: T0, tasks: tasks.map((t) => t.id), fitted: [],
  variants: { base: { name: 'as it is', files: { 'CLAUDE.md': GUIDE } }, change: { name: 'as it would be', files: { 'CLAUDE.md': change } } },
  models: { agent: AGENT, judge: JUDGE }, repeats: 1, measures: [{ name: 'tokens', better: 'lower' }],
  rule: 'paired-mean-one-sided-95', budget: { ms: 40 * 60_000, plan_share: 1 },
});

export const replay = (w: World, tasks: ReplayTask[], plan: ReplayPlan): Promise<EvalReport> =>
  runEval({ plan, tasks, root: join(w.dir, 'work'), env: w.env });

export const runsOf = (w: World, prompt: string): ModelRun[] => w.model.runs.filter((r) => r.prompt === prompt);
export const shown = (value: unknown): string => JSON.stringify(value, null, 2);

export interface Outside { host: string; port: number; connections: number }
export async function outsideHost(): Promise<Outside> {
  const host = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address;
  if (!host) throw Error('this machine has no address but loopback, so no host stands for one outside the replay: the sandbox\'s denial is unproven');
  const outside: Outside = { host, port: 0, connections: 0 };
  const server: Server = createServer((socket: Socket) => { outside.connections++; socket.end('reached\n'); });
  await new Promise<void>((done) => server.listen(0, '0.0.0.0', done));
  outside.port = (server.address() as AddressInfo).port;
  cleanups.push(() => new Promise<void>((done) => server.close(() => done())));
  return outside;
}

export function sections(text: string): { name: string; text: string }[] {
  return text.split(/^== /m).slice(1).map((part) => {
    const at = part.indexOf('\n');
    return { name: at < 0 ? part : part.slice(0, at), text: at < 0 ? '' : part.slice(at + 1) };
  });
}
