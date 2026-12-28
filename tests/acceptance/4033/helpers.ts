import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord, type Connection, type Event, type RecordStore } from '../../../packages/record/src/index.ts';
import { openAsks, type Asks } from '../../../packages/asks/src/index.ts';
import { openLedger, type Ledger } from '../../../packages/budget/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';
import { openRunner, type Plant, type Runner, type UtilityModel } from '../../../packages/runner/src/index.ts';

export const DAY = 86_400_000;
export const PRICE_USD = 0.01;
export const ISSUE = 'issue:4033-utility';
export const card: Connection = { writer: 'app', actor: 'you', scope: 'you' };

export type EndpointKind = 'http_chat' | 'http_messages';

export interface SentRequest { method: string; path: string; headers: IncomingHttpHeaders; body: Buffer }

export interface FixtureEndpoint {
  url: string;
  requests: SentRequest[];
  tokensOf(n: number): { input: number; output: number };
  replyOf(n: number): string;
  close(): Promise<void>;
}

const tokensOfCall = (n: number): { input: number; output: number } => ({ input: 311 + 7 * n, output: 9 + n });
const replyOfCall = (n: number): string => `Fixture title number ${n}`;

function answerBody(kind: EndpointKind, n: number, model: string): string {
  const { input, output } = tokensOfCall(n);
  if (kind === 'http_messages') {
    return JSON.stringify({
      id: `msg_fixture_${n}`, type: 'message', role: 'assistant', model,
      content: [{ type: 'text', text: replyOfCall(n) }], stop_reason: 'end_turn', stop_sequence: null,
      usage: { input_tokens: input, output_tokens: output },
    });
  }
  return JSON.stringify({
    id: `chatcmpl-fixture-${n}`, object: 'chat.completion', created: 1_790_000_000, model,
    choices: [{ index: 0, message: { role: 'assistant', content: replyOfCall(n) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: input, completion_tokens: output, total_tokens: input + output },
  });
}

export async function startFixtureEndpoint(kind: EndpointKind, model = 'fixture-small'): Promise<FixtureEndpoint> {
  const requests: SentRequest[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      requests.push({ method: req.method ?? '', path: req.url ?? '', headers: req.headers, body: Buffer.concat(chunks) });
      const body = answerBody(kind, requests.length - 1, model);
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
      res.end(body);
    });
  });
  await new Promise<void>((done, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', () => done()); });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    requests,
    tokensOf: tokensOfCall,
    replyOf: replyOfCall,
    close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }),
  };
}

export function utilityModelFor(endpoint: FixtureEndpoint, kind: EndpointKind): UtilityModel {
  return { kind, url: endpoint.url, model: 'fixture-small', max_tokens: 512, timeout_ms: 10_000 };
}

export interface World {
  dir: string;
  record: RecordStore;
  ledger: Ledger;
  runner: Runner;
  starts: unknown[];
  events(kind?: string): Promise<Event[]>;
  close(): Promise<void>;
}

function countingStarts(supervisor: Supervisor, starts: unknown[]): Supervisor {
  return new Proxy(supervisor, {
    get(target, key) {
      const value = Reflect.get(target, key, target) as unknown;
      if (typeof value !== 'function') return value;
      if (key === 'start') return (...args: unknown[]) => { starts.push(args[0]); return (value as (...a: unknown[]) => unknown).apply(target, args); };
      return (value as (...a: unknown[]) => unknown).bind(target);
    },
  });
}

export async function openWorld(o: { utility_model?: UtilityModel; plant?: Plant; env?: Record<string, string> } = {}): Promise<World> {
  const dir = mkdtempSync(join(tmpdir(), 'dh4033-'));
  const now = (): number => Date.now();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks: Asks = await openAsks({ record, now, deliver: () => undefined });
  const ledger = await openLedger({ record, asks, now, price: async () => PRICE_USD });
  const sup = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const starts: unknown[] = [];
  const env: Record<string, string> = { HOME: join(dir, 'home'), PATH: '/usr/bin:/bin', LANG: 'en_US.UTF-8', ...(o.env ?? {}) };
  const runner = await openRunner({
    record, asks, supervisor: countingStarts(sup, starts), ledger, now, root: join(dir, 'root'), loginPath: '/usr/bin:/bin', env,
    settings: {
      plan: { reserve_pct: 10 }, asks: { unblock: { deadline_ms: 2 * DAY } },
      ...(o.utility_model ? { utility_model: o.utility_model } : {}),
    },
    ...(o.plant ? { plant: o.plant } : {}),
  });
  const events = async (kind?: string): Promise<Event[]> => {
    const all: Event[] = [];
    for (let after = 0; ;) {
      const page = await record.read({ after, limit: 1000 });
      all.push(...page);
      if (page.length < 1000) break;
      after = page[page.length - 1]!.log_pos;
    }
    return kind ? all.filter((e) => e.kind === kind) : all;
  };
  return {
    dir, record, ledger, runner, starts, events,
    close: async () => {
      try {
        await runner.close();
        await sup.close();
        await record.close();
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

export async function approveBudget(w: World, capUsd: number): Promise<string> {
  return w.ledger.approve(card, { scope: { kind: 'issue', ref: ISSUE }, cap_usd: capUsd, ends: Date.now() + DAY });
}

export function objectsIn(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(objectsIn);
  if (typeof value !== 'object' || value === null) return [];
  const obj = value as Record<string, unknown>;
  return [obj, ...Object.values(obj).flatMap(objectsIn)];
}

export function eventsHoldingTokens(events: Event[], tokens: { input: number; output: number }): Event[] {
  return events.filter((e) => objectsIn(e.data).some((o) => o['input'] === tokens.input && o['output'] === tokens.output));
}

export async function processStarts(w: World): Promise<number> {
  return (await w.events('process.starting')).length;
}

export const fakeGithubToken = (): string => ['ghp', 'Zq8Lm3Rt7Wx2Kp9Vn4Bc6Hd1Fg5Js0Ya7Ue3'].join('_');

export const DIFF_MARKER = 'retryBudgetForFlakyLogin';

export function diffWithSecret(secret: string): string {
  return [
    'diff --git a/src/login.ts b/src/login.ts',
    '--- a/src/login.ts',
    '+++ b/src/login.ts',
    '@@ -1,3 +1,4 @@',
    ` export const ${DIFF_MARKER} = 3;`,
    `+const token = "${secret}";`,
    ' export function login() {',
    '   return fetch("/login");',
  ].join('\n');
}

const TOOL_KEYS = ['tools', 'tool_choice', 'functions', 'function_call'];

export function findingsOfSentRequests(requests: SentRequest[], secret: string): string[] {
  const findings: string[] = [];
  if (requests.length === 0) findings.push('no request reached the endpoint');
  for (const [i, r] of requests.entries()) {
    const text = r.body.toString('utf8');
    const headerText = JSON.stringify(r.headers);
    if (text.includes(secret) || headerText.includes(secret)) findings.push(`request ${i} carried the planted secret`);
    if (!text.includes(DIFF_MARKER)) findings.push(`request ${i} did not carry the diff`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      findings.push(`request ${i} is not JSON`);
      continue;
    }
    const keys = objectsIn(parsed).flatMap((o) => Object.keys(o)).filter((k) => TOOL_KEYS.includes(k));
    if (keys.length) findings.push(`request ${i} carried tool definitions: ${[...new Set(keys)].join(', ')}`);
  }
  return findings;
}

export async function summarizeDiffWithSecret(w: World, endpoint: FixtureEndpoint): Promise<{ result: Awaited<ReturnType<Runner['utility']>>; findings: string[] }> {
  await approveBudget(w, 1);
  const secret = fakeGithubToken();
  const result = await w.runner.utility({ task: 'summary', text: diffWithSecret(secret), issue: ISSUE });
  return { result, findings: findingsOfSentRequests(endpoint.requests, secret) };
}
