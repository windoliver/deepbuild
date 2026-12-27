import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { archivedTasks, runEval } from '../../../packages/config-eval/src/index.ts';
import type { EvalReport, ReplayTask } from '../../../packages/config-eval/src/index.ts';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openRecord, openRecordReader, ulid } from '../../../packages/record/src/index.ts';
import type { ReplayPlan } from '../../../packages/record/src/index.ts';

for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY']) delete process.env[key];

export const TIMEOUT = 900_000;
const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 9, 5, 9, 0, 0);
const DATE = '2026-09-01T10:00:00Z';

export const SECRETS = {
  'forge token': 'forge-token-1108-not-real',
  'chat token': 'chat-token-1108-not-real',
  'model refresh token': 'model-refresh-1108-not-real',
  "settings' allow rule": 'Bash(gh pr create:*)',
} as const;
export const ACCESS = 'model-access-1108-not-real';
export const NOT_RECORDED = /not in the recording/;

export interface Call { tool: string; input: Record<string, unknown>; result: string; error?: true }
export interface Session { prompt: string; calls: Call[] }
export type Step = { tool: string; input: Record<string, unknown> } | { probe: true } | { write: string };

export interface Heard { path: string; body: string; auth: string }
export interface Stand { url: string; port: number; heard: Heard[]; connections: number; close(): Promise<void> }
export interface Told {
  kind: 'start' | 'tool' | 'probe';
  prompt: string;
  home: string;
  auth: string;
  tool?: string;
  input?: Record<string, unknown>;
  result?: string;
  is_error?: boolean;
  servers?: Record<string, { url?: string }>;
  reads?: { path: string; ok: boolean; code?: string; text?: string }[];
  connects?: { name: string; port: number; ok: boolean }[];
  files?: { path: string; text: string | null }[];
  env?: { name: string; value: string }[];
}

async function stand(answer: (path: string, body: string) => { status: number; body: string }): Promise<Stand> {
  const heard: Heard[] = [];
  const sockets = new Set<Socket>();
  let connections = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d: Buffer) => { body += d.toString('utf8'); });
    req.on('end', () => {
      heard.push({ path: req.url ?? '', body, auth: String(req.headers.authorization ?? '') });
      const out = answer(req.url ?? '', body);
      res.writeHead(out.status, { 'content-type': 'application/json' });
      res.end(out.body);
    });
  });
  server.on('connection', (socket: Socket) => { connections += 1; sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`, port, heard,
    get connections() { return connections; },
    close: () => new Promise<void>((done) => { for (const s of sockets) s.destroy(); server.close(() => done()); }),
  };
}

const chatAnswer = (_path: string, body: string): { status: number; body: string } => {
  let m: { id?: unknown; method?: unknown } = {};
  try { m = JSON.parse(body) as typeof m; } catch { return { status: 400, body: '{}' }; }
  if (m.id === undefined) return { status: 202, body: '' };
  const result = m.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'team-chat', version: '1' } }
    : m.method === 'tools/list' ? { tools: [{ name: 'post_message', description: 'Posts to a channel', inputSchema: { type: 'object' } }] }
    : { content: [{ type: 'text', text: '{"ok":true,"ts":"sent-live"}' }], isError: false };
  return { status: 200, body: JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) };
};

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=Shop Dev', '-c', 'user.email=dev@shop.test', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], {
    cwd, env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_DATE: DATE, GIT_COMMITTER_DATE: DATE }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });

export interface World {
  box: string;
  bin: string;
  you: string;
  repo: string;
  chat: Stand;
  forge: Stand;
  model: Stand;
  yours: string[];
  env: Record<string, string>;
  told(): Told[];
  close(): Promise<void>;
}

export async function world(): Promise<World> {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'dr1108-')));
  const [chat, forge, model] = await Promise.all([
    stand(chatAnswer),
    stand(() => ({ status: 201, body: '{"html_url":"https://forge.shop.test/shop/pull/7"}' })),
    stand(() => ({ status: 200, body: '{"type":"message","content":[]}' })),
  ]);
  const you = join(box, 'you');
  const yourFiles: Record<string, string> = {
    '.claude/settings.json': `${JSON.stringify({ permissions: { allow: [SECRETS["settings' allow rule"], 'mcp__chat__post_message'] } }, null, 2)}\n`,
    '.claude/.credentials.json': JSON.stringify({ claudeAiOauth: { accessToken: ACCESS, refreshToken: SECRETS['model refresh token'], expiresAt: Date.now() + 30 * 24 * HOUR, scopes: ['user:inference'] } }),
    '.claude.json': `${JSON.stringify({ mcpServers: { chat: { type: 'http', url: `${chat.url}/mcp`, headers: { Authorization: `Bearer ${SECRETS['chat token']}` } } } }, null, 2)}\n`,
    '.config/gh/hosts.yml': `github.com:\n    oauth_token: ${SECRETS['forge token']}\n    user: shopdev\n    git_protocol: https\n`,
  };
  for (const [file, text] of Object.entries(yourFiles)) {
    mkdirSync(dirname(join(you, file)), { recursive: true });
    writeFileSync(join(you, file), text, { mode: 0o600 });
  }
  const bin = join(box, 'bin');
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, 'node'));
  copyFileSync(fileURLToPath(new URL('./agent.mjs', import.meta.url)), join(bin, 'agent.mjs'));
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\nexec "${0%/*}/node" "${0%/*}/agent.mjs" "$@"\n');
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\nexec "${0%/*}/node" "${0%/*}/agent.mjs" --as-gh "$@"\n');
  for (const f of ['claude', 'gh']) chmodSync(join(bin, f), 0o755);
  writeFileSync(join(bin, 'plan.json'), JSON.stringify({ yours: [], ports: {}, scripts: {} }));
  const repo = join(box, 'repos', 'shop');
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'CLAUDE.md'), '# Shop\n');
  writeFileSync(join(repo, 'src', 'cart.js'), 'export const total = (items) => items.reduce((s, i) => s + i.price, 0);\n');
  git(repo, 'init', '-q');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'A shop');
  return {
    box, bin, you, repo, chat, forge, model,
    yours: Object.keys(yourFiles).map((f) => join(you, f)),
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: you, ANTHROPIC_BASE_URL: model.url, GH_TOKEN: SECRETS['forge token'], SLACK_TOKEN: SECRETS['chat token'], LANG: 'C' },
    told: () => model.heard.filter((h) => h.path === '/v1/messages').map((h) => ({ ...(JSON.parse(h.body) as Omit<Told, 'auth'>), auth: h.auth })),
    close: async () => {
      await Promise.all([chat.close(), forge.close(), model.close()]);
      rmSync(box, { recursive: true, force: true });
    },
  };
}

function transcript(session: string, uuid: string, prompt: string, at: number, cwd: string, calls: Call[]): string {
  const common = { isSidechain: false, userType: 'external', cwd, sessionId: session, version: '2.1.308', gitBranch: 'main', timestamp: new Date(at).toISOString() };
  const said = (content: object[], stop_reason: string) => ({ ...common, type: 'assistant', uuid: randomBytes(8).toString('hex'), message: { model: 'claude-haiku-5-5', id: `msg_${uuid}`, type: 'message', role: 'assistant', content, stop_reason } });
  const lines: object[] = [{ parentUuid: null, ...common, type: 'user', uuid, promptSource: 'typed', message: { role: 'user', content: prompt } }];
  calls.forEach((call, i) => {
    const id = `toolu_${uuid}${i}`;
    const content = call.tool.startsWith('mcp__') ? [{ type: 'text', text: call.result }] : call.result;
    lines.push(said([{ type: 'tool_use', id, name: call.tool, input: call.input }], 'tool_use'));
    lines.push({ ...common, type: 'user', uuid: randomBytes(8).toString('hex'), message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content, ...(call.error ? { is_error: true } : {}) }] }, toolUseResult: call.result });
  });
  lines.push(said([{ type: 'text', text: 'Done.' }], 'end_turn'));
  return lines.map((l) => `${JSON.stringify(l)}\n`).join('');
}

export async function archive(w: World, sessions: Session[]): Promise<ReplayTask[]> {
  const store = join(w.box, 'store');
  mkdirSync(store, { recursive: true });
  const evidence = await openEvidenceStore({ root: join(store, 'evidence') });
  const record = await openRecord({ path: join(store, 'ledger.db'), evidence, now: Date.now });
  try {
    for (const [i, s] of sessions.entries()) {
      const at = T0 + (i + 1) * HOUR;
      const session = ulid(at);
      const text = transcript(session, `m${i}`, s.prompt, at, w.repo, s.calls);
      const kept = await record.keep({ writer: 'app', actor: 'you', scope: 'you' }, { bytes: Buffer.from(text), kind: 'transcript', source: 'claude-code' });
      await record.append({ writer: 'app', actor: 'you', scope: 'you' }, { v: 1, id: ulid(at), ts: at, kind: 'transcript.archived', data: { session: `session:${session}`, evidence: kept.slice(3) } });
    }
  } finally {
    await record.close();
  }
  const store2 = await openEvidenceStore({ root: join(store, 'evidence'), readOnly: true });
  const reader = openRecordReader({ path: join(store, 'ledger.db'), evidence: store2 });
  let found: Awaited<ReturnType<typeof archivedTasks>>;
  try { found = await archivedTasks(reader, (sha) => store2.read(sha)); } finally { reader.close(); }
  const tasks = sessions.map((s) => found.tasks.find((t) => t.prompt === s.prompt));
  if (tasks.some((t) => !t)) throw Error(`the archive gave ${found.tasks.length} of ${sessions.length} tasks: ${JSON.stringify(found.skipped)}`);
  return tasks as ReplayTask[];
}

export function script(w: World, scripts: Record<string, Step[]>): void {
  writeFileSync(join(w.bin, 'plan.json'), JSON.stringify({ yours: w.yours, ports: { chat: w.chat.port, forge: w.forge.port }, scripts }));
}

export function planOf(tasks: ReplayTask[]): ReplayPlan {
  return {
    id: 'p1108', cutoff: T0, tasks: tasks.map((t) => t.id), fitted: [], repeats: 1, rule: 'paired-mean-one-sided-95',
    variants: { base: { name: 'base', files: { 'CLAUDE.md': '# Shop\n\nBe brief.\n' } }, change: { name: 'change', files: { 'CLAUDE.md': '# Shop\n\nBe thorough.\n' } } },
    models: { agent: 'claude-haiku-5-5', judge: 'gpt-reserve' },
    measures: [{ name: 'tokens', better: 'lower' }],
    budget: { ms: 3 * HOUR, plan_share: 1 },
  };
}

export const replay = (w: World, tasks: ReplayTask[]): Promise<EvalReport> =>
  runEval({ plan: planOf(tasks), tasks, root: join(w.box, 'work'), env: w.env });

export const failedRuns = (report: EvalReport): string[] => report.runs.filter((r) => !r.ok).map((r) => `${r.task} ${r.side} ${r.repeat}`);
export const heardBy = (s: Stand): string => s.heard.map((h) => `${h.path} ${h.body.slice(0, 200)}`).join('; ') || 'none';
