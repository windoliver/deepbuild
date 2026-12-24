import { createHash } from 'node:crypto';
import type { Ledger, RunRequest } from '@deepbuild/budget';
import type { JsonValue } from '@deepbuild/contracts';
import { scrubText } from '@deepbuild/evidence';
import { ulid, type Connection, type RecordStore } from '@deepbuild/record';
import type { Plant, UtilityJob, UtilityModel, UtilityResult } from './types.js';

const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const TITLE_CHARS = 60;
const ANSWER_BYTES = 1024 * 1024;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const ASKED = {
  title: 'Write a title of at most eight words for the task below. Answer with the title alone.',
  summary: 'Summarize the text below in at most three sentences. Answer with the summary alone.',
};
const CLOSES = "'ask.answered', 'ask.defaulted', 'ask.escalated', 'ask.cancelled', 'ask.superseded', 'ask.moot'";
const PLANTED_TOOLS = [{ name: 'read_file', description: 'Reads a file', input_schema: { type: 'object', properties: { path: { type: 'string' } } } }];

interface UtilityCaller {
  record: RecordStore;
  ledger: Ledger;
  now: () => number;
  env: Readonly<Record<string, string | undefined>>;
  model?: UtilityModel | undefined;
  plant?: Plant | undefined;
  asked: Map<string, { run: string; inputs: string; ask: string }>;
}

const firstLine = (text: string): string => (text.split('\n').map((line) => line.trim()).find(Boolean) ?? '').slice(0, TITLE_CHARS);

function reachable(model: UtilityModel): boolean {
  if (!URL.canParse(model.url)) return false;
  const url = new URL(model.url);
  if (url.username || url.password || url.search || url.hash) return false;
  const loopback = LOOPBACK.has(url.hostname);
  return model.kind === 'local_http' ? loopback && /^https?:$/.test(url.protocol) : url.protocol === 'https:' || (url.protocol === 'http:' && loopback);
}

function requestOf(model: UtilityModel, task: UtilityJob['task'], text: string, key: string | undefined, plant: Plant | undefined): { at: string; headers: Record<string, string>; body: Record<string, unknown> } {
  const max_tokens = model.max_tokens ?? 512;
  const tools = plant === 'utility-passes-tools' ? { tools: PLANTED_TOOLS } : {};
  const base = model.url.replace(/\/+$/, '');
  if (model.kind === 'http_messages') {
    return {
      at: `${base}/messages`,
      headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', ...(key ? { 'x-api-key': key } : {}) },
      body: { model: model.model, max_tokens, system: ASKED[task], messages: [{ role: 'user', content: text }], ...tools },
    };
  }
  return {
    at: `${base}/chat/completions`,
    headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: { model: model.model, max_tokens, messages: [{ role: 'system', content: ASKED[task] }, { role: 'user', content: text }], ...tools },
  };
}

function answerOf(kind: UtilityModel['kind'], reply: unknown): { text: string; usage: { input: number; output: number } } | undefined {
  const r = reply as { choices?: { message?: { content?: unknown } }[]; content?: { text?: unknown }[]; usage?: Record<string, unknown> } | null;
  const text = kind === 'http_messages' ? r?.content?.[0]?.text : r?.choices?.[0]?.message?.content;
  const input = kind === 'http_messages' ? r?.usage?.input_tokens : r?.usage?.prompt_tokens;
  const output = kind === 'http_messages' ? r?.usage?.output_tokens : r?.usage?.completion_tokens;
  const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  if (typeof text !== 'string' || !count(input) || !count(output)) return undefined;
  return { text: text.trim(), usage: { input, output } };
}

async function declined(o: UtilityCaller, ask: string): Promise<boolean> {
  const [close] = (await o.record.raw(`SELECT kind, data FROM events WHERE subject = ? AND kind IN (${CLOSES}, 'default.undone') ORDER BY log_pos DESC LIMIT 1`, [ask])) as { kind: string; data: string }[];
  return close !== undefined && close.kind !== 'default.undone' && !(close.kind === 'ask.answered' && (JSON.parse(close.data) as { decision?: unknown }).decision === 'allow');
}

async function reserve(o: UtilityCaller, request: RunRequest): Promise<{ usd: number } | { cause: 'budget' | 'price'; ask?: string }> {
  try {
    const outcome = await o.ledger.request(CORE, request);
    if (outcome.status === 'started') return { usd: outcome.reserved[0]?.usd ?? 0 };
    return { cause: outcome.status === 'BLOCKED' && outcome.cause === 'price' ? 'price' : 'budget', ...('ask' in outcome ? { ask: outcome.ask } : {}) };
  } catch (error) {
    if (!(error instanceof Error && /already reserved its price/.test(error.message))) throw error;
    const [held] = (await o.record.raw("SELECT data FROM events WHERE kind = 'spend.reserved' AND subject = ? ORDER BY log_pos LIMIT 1", [request.run])) as { data: string }[];
    return { usd: (JSON.parse(held?.data ?? '{}') as { budgets?: { usd: number }[] }).budgets?.[0]?.usd ?? 0 };
  }
}

async function answerFrom(model: UtilityModel, reply: Response): Promise<ReturnType<typeof answerOf>> {
  if (!reply.ok || !reply.body || Number(reply.headers.get('content-length') ?? 0) > ANSWER_BYTES) return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of reply.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > ANSWER_BYTES) return undefined;
    chunks.push(chunk);
  }
  try {
    return answerOf(model.kind, JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch {
    return undefined;
  }
}

const turns = new WeakMap<UtilityCaller['asked'], Promise<unknown>>();

export function callUtility(o: UtilityCaller, job: UtilityJob): Promise<UtilityResult> {
  const turn = (turns.get(o.asked) ?? Promise.resolve()).then(() => callInTurn(o, job));
  turns.set(o.asked, turn.catch(() => undefined));
  return turn;
}

async function callInTurn(o: UtilityCaller, job: UtilityJob): Promise<UtilityResult> {
  const model = o.model;
  if (!model) return job.task === 'title' ? { status: 'done', text: firstLine(job.text) } : { status: 'failed', why: 'no utility_model is set, so there is no summary' };
  if (!reachable(model)) return { status: 'failed', why: "utility_model's url must be https, or plain http on loopback (local_http: loopback only), with no credentials, query or fragment" };
  const key = model.secret_handle ? o.env[model.secret_handle] : undefined;
  if (model.secret_handle && !key) return { status: 'failed', why: `the secret handle ${model.secret_handle} holds no value` };
  const env = Object.fromEntries(Object.entries(o.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  const text = o.plant === 'utility-skips-scrub' ? job.text : scrubText(job.text, { held: key ? [key] : [], env });
  const check = `utility.${job.task}`;
  const inputs = createHash('sha256').update(text).digest('hex');
  const waits = `${job.issue}\n${job.task}`;
  const blocked = (run: string, cause: 'budget' | 'price', ask?: string): UtilityResult => ({
    status: 'BLOCKED', cause, run, ...(ask ? { ask } : {}), why: cause === 'price' ? `nothing knows the price of ${check}` : `no budget covering ${job.issue} has room for it`,
  });
  let run = `run:${ulid(o.now())}`;
  let price: number | undefined;
  const held = o.asked.get(waits);
  if (held) {
    if (await declined(o, held.ask)) {
      o.asked.delete(waits);
      return { status: 'BLOCKED', cause: 'budget', run: held.run, ask: held.ask, why: `${held.ask}, the budget it asked for, closed without a yes` };
    }
    const again = await reserve(o, { run: held.run, check, inputs: held.inputs, issue: job.issue });
    if (!('usd' in again)) return blocked(held.run, again.cause, again.ask ?? held.ask);
    o.asked.delete(waits);
    if (held.inputs === inputs) [run, price] = [held.run, again.usd];
    else await o.ledger.charge(CORE, held.run, 0).catch(() => undefined);
  }
  if (price === undefined) {
    const fresh = await reserve(o, { run, check, inputs, issue: job.issue });
    if (!('usd' in fresh)) {
      if (fresh.ask) o.asked.set(waits, { run, inputs, ask: fresh.ask });
      return blocked(run, fresh.cause, fresh.ask);
    }
    price = fresh.usd;
  }
  const request = requestOf(model, job.task, text, key, o.plant);
  const timeout_ms = model.timeout_ms ?? 10_000;
  let answer: ReturnType<typeof answerOf>;
  let why = `the endpoint gave no ${model.kind} answer of at most ${ANSWER_BYTES} bytes`;
  try {
    const reply = await fetch(request.at, { method: 'POST', headers: request.headers, body: JSON.stringify(request.body), redirect: 'error', signal: AbortSignal.timeout(timeout_ms) });
    answer = await answerFrom(model, reply);
    if (!reply.ok) why = `the endpoint answered ${reply.status}`;
    if (!answer) await reply.body?.cancel().catch(() => undefined);
  } catch (error) {
    why = error instanceof Error && error.name === 'TimeoutError' ? `the endpoint did not answer within ${timeout_ms} ms` : 'the endpoint could not be reached';
  }
  if (!answer) {
    await o.ledger.charge(CORE, run, 0).catch(() => undefined);
    return { status: 'failed', run, why };
  }
  await o.ledger.charge(CORE, run, price).catch(() => undefined);
  const ts = o.now();
  const data = { run, task: job.task, endpoint: model.kind, model: model.model, usage: answer.usage };
  try {
    await o.record.append(CORE, { v: 1, id: ulid(ts), kind: 'utility.called', ts, subject: run, data: data as JsonValue });
  } catch {
    return { status: 'failed', run, why: 'the record refused the call\'s utility.called event, so its answer is not used' };
  }
  return { status: 'done', text: job.task === 'title' ? firstLine(answer.text) : answer.text, run, usage: answer.usage };
}
