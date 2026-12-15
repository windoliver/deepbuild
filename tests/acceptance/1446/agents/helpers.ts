import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { encodePng } from '../../1915/fixtures/planted/atlas.mjs';
import { deepHook } from '../../1915/helpers.ts';
import { outcomeOf } from '../../1923/helpers.ts';
import { childEnv, own } from '../../325/helpers.ts';
import { CLI, NODE, allEvents, deep, isObject, job, lastPos, openWorld, outputOf, sha256, show, stored, type Json, type Outcome, type World } from '../../125/jobs/helpers.ts';
import { packageDigest } from '../../../../packages/extension-host/src/index.ts';

export { none, TIMEOUT } from '../../125/jobs/helpers.ts';

export const AC1 = 'AC1 #1446.059cab05';
const RECORD = fileURLToPath(new URL('../../124/fixtures/mcp-record.sh', import.meta.url));
const SERVED = fileURLToPath(new URL('../../1944/fixtures/served.ts.fixture', import.meta.url));

export const PACKAGE = { id: 'test/images-a', version: '1.0.0' } as const;
export const MODEL = {
  name: 'pictures-a', provider: 'images@1', model: 'dh1446-fixture-image', license: 'LicenseRef-dh1446-fixture',
  sizes: [[64, 64]], timeout: 60, max_bytes: 1_000_000, concurrent: 1,
} as const;
export const TOOL = `${MODEL.name}@${PACKAGE.version}`;

export type Agent = 'claude-code' | 'codex';
export const PARAMS: Record<Agent, { prompt: string; frames: number; size: [number, number]; seed: number; steps: number }> = {
  'claude-code': { prompt: 'a red fox sitting in snow, side view', frames: 1, size: [64, 64], seed: 7, steps: 4 },
  codex: { prompt: 'a grey heron standing in reeds, side view', frames: 1, size: [64, 64], seed: 11, steps: 4 },
};

export interface ImageCall { start: number; end: number; body: Json; answer: string | null }
export interface Images { endpoint: string; calls: ImageCall[]; hits: string[] }

export function pictureFor(prompt: string, seed: number, width: number, height: number): Buffer {
  const h = createHash('sha256').update(`${prompt}\n${seed}`).digest();
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (h[0]! + x * 4) & 255;
      data[i + 1] = (h[1]! + y * 4) & 255;
      data[i + 2] = h[2]! ^ ((x * y) & 255);
      data[i + 3] = 255;
    }
  }
  return encodePng({ width, height, data });
}

function bodyOf(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => resolve(Buffer.concat(parts)));
  });
}

const closers: (() => Promise<void>)[] = [];
afterAll(async () => { for (const close of closers.splice(0)) await close(); }, 30_000);

export async function openImages(): Promise<Images> {
  const images: Images = { endpoint: '', calls: [], hits: [] };
  const server = createServer(async (req, res) => {
    const start = Date.now();
    images.hits.push(`${req.method} ${req.url}`);
    const raw = await bodyOf(req);
    if (req.method !== 'POST' || req.url !== '/v1/images/generations') { res.writeHead(404).end(); return; }
    let body: Json = {};
    try { body = JSON.parse(raw.toString('utf8')) as Json; } catch { body = {}; }
    const call: ImageCall = { start, end: 0, body, answer: null };
    images.calls.push(call);
    const size = /^(\d+)x(\d+)$/.exec(String(body.size ?? ''));
    if (!size || typeof body.prompt !== 'string' || !Number.isInteger(body.seed)) {
      res.on('finish', () => { call.end = Date.now(); });
      res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'a call names a prompt, a size as <w>x<h> and an integer seed' }));
      return;
    }
    const png = pictureFor(body.prompt, Number(body.seed), Number(size[1]), Number(size[2]));
    call.answer = sha256(png);
    res.on('finish', () => { call.end = Date.now(); });
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ created: Math.floor(start / 1000), data: [{ b64_json: png.toString('base64') }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  closers.push(() => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }));
  images.endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  return images;
}

export function imagePackage(w: World, endpoint: string): string {
  const dir = join(w.base.tmp, 'images-a');
  mkdirSync(dir, { recursive: true });
  copyFileSync(SERVED, join(dir, 'index.ts'));
  writeFileSync(join(dir, 'probe.json'), JSON.stringify({ models: [{ name: MODEL.name, endpoint }] }));
  const manifest = { ...PACKAGE, access: { words: [] }, models: [MODEL], requires: { preview: ['deep.registerModel'] } };
  const file = join(dir, 'deepbuild.json');
  writeFileSync(file, `${JSON.stringify({ ...manifest, digest: `d1:${'0'.repeat(64)}` }, null, 2)}\n`);
  writeFileSync(file, `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
  return dir;
}

export interface Drawing { w: World; images: Images }
export async function openDrawingWorld(): Promise<Drawing> {
  const hook = await deepHook();
  if (typeof hook === 'string') throw Error(hook);
  const w = await openWorld();
  const images = await openImages();
  const installed = await deep(w, ['install', imagePackage(w, images.endpoint)]);
  expect(installed.code, `the package ${PACKAGE.id}, its models row ${MODEL.name} on provider images@1 at ${images.endpoint}, installs: ${installed.out}`).toBe(0);
  const listed = await job(w, { op: 'list' });
  const kinds = Array.isArray(listed.value.kinds) ? (listed.value.kinds as Json[]) : [];
  const drawing = kinds.find((k) => k.kind === 'drawing');
  const tools = Array.isArray(drawing?.tools) ? (drawing.tools as Json[]) : [];
  expect(tools.map((t) => t.tool), `deep_job lists ${TOOL} for drawing once ${PACKAGE.id} installed: ${show(drawing ?? listed.value, 1500)}`).toContain(TOOL);
  return { w, images };
}

export function agentVersion(agent: Agent): string {
  const r = spawnSync(agent === 'claude-code' ? 'claude' : 'codex', ['--version'], { encoding: 'utf8' });
  if (r.status !== 0) expect.fail(`BLOCKED: ${agent}'s command isn't on PATH: ${r.error?.message ?? r.stderr}`);
  return r.stdout.trim().split(/\s+/).find((word) => /^\d+\.\d+\.\d+/.test(word)) ?? r.stdout.trim();
}

function signIn(agent: Agent, home: string): Record<string, string> {
  if (agent === 'claude-code') {
    if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) expect.fail('BLOCKED: the live Claude Code session signs in with CLAUDE_CODE_OAUTH_TOKEN; it is not set');
    mkdirSync(join(home, '.claude'), { recursive: true });
    return { CLAUDE_CODE_OAUTH_TOKEN: process.env.CLAUDE_CODE_OAUTH_TOKEN!, CLAUDE_CONFIG_DIR: join(home, '.claude'), MCP_TOOL_TIMEOUT: '900000' };
  }
  const codexHome = join(home, '.codex');
  mkdirSync(codexHome, { recursive: true });
  if (process.env.CODEX_API_KEY) return { CODEX_HOME: codexHome, CODEX_API_KEY: process.env.CODEX_API_KEY };
  const real = join(homedir(), '.codex', 'auth.json');
  if (!existsSync(real)) expect.fail('BLOCKED: the live Codex session needs CODEX_API_KEY or ~/.codex/auth.json');
  copyFileSync(real, join(codexHome, 'auth.json'));
  chmodSync(join(codexHome, 'auth.json'), 0o600);
  return { CODEX_HOME: codexHome };
}

function runAgent(argv: string[], env: NodeJS.ProcessEnv, cwd: string, stdin: string): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(argv[0]!, argv.slice(1), { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
    // deadline: a session that never exits is stopped by its PID, so the test reads its exit instead of hanging
    const timer = setTimeout(() => child.kill('SIGKILL'), 1_200_000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
    child.stdin.end(stdin);
  });
}

export const promptFor = (agent: Agent): string => [
  'This session is scripted: no one will answer a question.',
  'Make one picture with the MCP tool deep_job, and use no other tool. Call deep_job once with exactly these arguments:',
  JSON.stringify({ op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify(PARAMS[agent]), inputs: [] }),
  'When it answers, reply with the status it gave and the sha256 of its output frame.0, then DONE.',
].join('\n');

export interface Asked { args: Json; reply: Outcome }
export interface Session { agent: Agent; version: string; startedAt: number; since: number; asked: Asked[]; out: string }

export async function session(d: Drawing, agent: Agent): Promise<Session> {
  const version = agentVersion(agent);
  const home = d.w.base.home;
  const signed = signIn(agent, home);
  const log = join(d.w.base.tmp, `mcp-${agent}`);
  mkdirSync(log, { recursive: true });
  const server = { command: '/bin/bash', args: [RECORD, log, NODE, CLI, 'mcp'] };
  let argv: string[];
  if (agent === 'claude-code') {
    const config = join(d.w.base.tmp, 'mcp.json');
    writeFileSync(config, JSON.stringify({ mcpServers: { deep: { type: 'stdio', ...server, env: { HOME: home } } } }));
    argv = ['claude', '-p', '--mcp-config', config, '--strict-mcp-config', '--setting-sources', 'user', '--allowedTools', 'mcp__deep__deep_job', '--output-format', 'stream-json', '--verbose'];
  } else {
    writeFileSync(join(signed.CODEX_HOME!, 'config.toml'), [
      '[mcp_servers.deep]', `command = ${JSON.stringify(server.command)}`, `args = ${JSON.stringify(server.args)}`, `env = { HOME = ${JSON.stringify(home)} }`, 'tool_timeout_sec = 900', '',
      '[mcp_servers.deep.tools.deep_job]', 'approval_mode = "approve"', '',
    ].join('\n'));
    argv = ['codex', 'exec', '--skip-git-repo-check', '--json', '-s', 'workspace-write', '-'];
  }
  const since = await lastPos(d.w.hub);
  const startedAt = Date.now();
  const ran = await runAgent(argv, { ...childEnv(home), ...signed }, d.w.base.repo, promptFor(agent));
  expect(ran.code, `the ${agent} session exited 0: ${ran.out.slice(-1500)}`).toBe(0);
  const read = (dir: 'in' | 'out'): Json[] => {
    const file = join(log, `${dir}.jsonl`);
    if (!existsSync(file)) return [];
    return readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as Json]; } catch { return []; } });
  };
  const answers = new Map(read('out').filter((l) => l.id !== undefined).map((l) => [String(l.id), l]));
  const asked = read('in')
    .filter((l) => l.method === 'tools/call' && l.params?.name === 'deep_job')
    .map((l) => ({ args: (l.params.arguments ?? {}) as Json, reply: outcomeOf(answers.get(String(l.id))) }));
  return { agent, version, startedAt, since, asked, out: ran.out };
}

export async function judgeDrawing(d: Drawing, s: Session): Promise<string[]> {
  const runs = s.asked.filter((a) => a.args.op === 'run');
  if (!runs.length) return [`the ${s.agent} session made no deep_job run; its deep_job calls were ${show(s.asked.map((a) => a.args))}; it said ${s.out.slice(-1200)}`];
  const done = runs.find((a) => a.args.kind === 'drawing' && a.args.tool === TOOL && a.reply.value.status === 'done');
  if (!done) return [`no deep_job run of drawing on ${TOOL} from the ${s.agent} session ended done: ${show(runs.map((a) => ({ args: a.args, reply: a.reply.text.slice(0, 600) })), 2500)}`];
  const out: string[] = [];
  let params: Json = {};
  try { params = JSON.parse(String(done.args.params)) as Json; } catch { params = {}; }
  const frame = outputOf(done.reply, 'frame.0');
  const sha = String(frame?.sha256 ?? '');
  const kept = stored(d.w, sha);
  if (!kept || sha256(kept) !== sha) out.push(`the evidence store holds no asset under frame.0's hash ${sha || '(none given)'}: ${done.reply.text.slice(0, 800)}`);
  const call = d.images.calls.find((c) => c.answer === sha);
  if (!call) out.push(`frame.0 ${sha || '(none given)'} is not the bytes of any picture the fixture answered (${d.images.calls.map((c) => c.answer).join(', ') || 'none'})`);
  else if (call.body.prompt !== params.prompt || call.body.seed !== params.seed || call.body.size !== `${params.size?.[0]}x${params.size?.[1]}` || call.body.num_inference_steps !== params.steps) out.push(`the fixture's answer kept as frame.0 was for ${show(call.body)}, not the job's prompt, seed, size and steps ${show(params)}`);
  const m = isObject(frame?.made_by) ? (frame!.made_by as Json) : {};
  const want: Json = { tool: MODEL.name, version: PACKAGE.version, input: {}, model: MODEL.model, prompt: params.prompt, synthetic: true, output: { seed: params.seed, steps: params.steps } };
  for (const [key, value] of Object.entries(want)) if (JSON.stringify(m[key]) !== JSON.stringify(value)) out.push(`frame.0's made_by.${key} is ${show(m[key])}, not ${show(value)}`);
  const cost = isObject(m.cost) ? (m.cost as Json) : {};
  if (typeof cost.gpu_hours !== 'number' || !(cost.gpu_hours >= 0) || cost.host !== 'local') out.push(`frame.0's made_by.cost is ${show(m.cost)}, not {gpu_hours, host: "local"} for a model served on this machine`);
  const events = (await allEvents(d.w.hub)).filter((e) => e.log_pos > s.since);
  const ended = events.filter((e) => e.kind === 'job.ended' && e.data?.model === MODEL.name);
  const answered = d.images.calls.filter((c) => c.start >= s.startedAt);
  if (ended.length !== answered.length) out.push(`the fixture answered ${answered.length} call${answered.length === 1 ? '' : 's'} during the ${s.agent} session, and the record holds ${ended.length} job.ended naming ${MODEL.name}: every answer is one of the hub's calls`);
  for (const e of ended) if (e.data.usage !== undefined || e.data.binary !== undefined || typeof e.data.cost_gpu_hours !== 'number') out.push(`the hub's call ${String(e.data.job)} to ${MODEL.name} counts as an agent's run or plan usage, or costs no GPU-hours: ${show(e.data)}`);
  const headless = events.filter((e) => e.kind === 'job.recorded' && e.data?.agent);
  if (headless.length) out.push(`a headless agent job ran on the plan while the ${s.agent} session made its picture: ${show(headless.map((e) => e.data))}`);
  return out;
}

export const PROOF_DIR = join(tmpdir(), 'deep-1446-agents-proof');
export function prove(d: Drawing, s: Session): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  const run = { agent: { name: s.agent, version: s.version }, deep_job: s.asked.map((a) => ({ args: a.args, reply: a.reply.value })), fixture: d.images.calls };
  writeFileSync(join(PROOF_DIR, `${s.agent}.json`), `${JSON.stringify(run, null, 2)}\n`);
}
