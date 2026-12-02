import { createHash } from 'node:crypto';
import type { Ledger } from '@deepbuild/budget';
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
const PLANTED_TOOLS = [{ name: 'read_file', description: 'Reads a file', input_schema: { type: 'object', properties: { path: { type: 'string' } } } }];

export interface UtilityCaller {
  record: RecordStore;
  ledger: Ledger;
  now: () => number;
  env: Readonly<Record<string, string | undefined>>;
  model?: UtilityModel | undefined;
  plant?: Plant | undefined;
}

const firstLine = (text: string): string => (text.split('\n').map((line) => line.trim()).find(Boolean) ?? '').slice(0, TITLE_CHARS);

const reachable = (url: URL): boolean => url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK.has(url.hostname));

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

export async function callUtility(o: UtilityCaller, job: UtilityJob): Promise<UtilityResult> {
  const model = o.model;
  if (!model) return job.task === 'title' ? { status: 'done', text: firstLine(job.text) } : { status: 'failed', run: '', why: 'no utility_model is set, so there is no summary' };
  const run = `run:${ulid(o.now())}`;
  const url = URL.canParse(model.url) ? new URL(model.url) : undefined;
  if (!url || !reachable(url)) return { status: 'failed', run, why: `utility_model's url must be https, or plain http on loopback, not ${JSON.stringify(model.url)}` };
  const key = model.secret_handle ? o.env[model.secret_handle] : undefined;
  if (model.secret_handle && !key) return { status: 'failed', run, why: `the secret handle ${model.secret_handle} holds no value` };
  const text = o.plant === 'utility-skips-scrub' ? job.text : scrubText(job.text, { held: key ? [key] : [] });
  const outcome = await o.ledger.request(CORE, { run, check: `utility.${job.task}`, inputs: createHash('sha256').update(text).digest('hex'), issue: job.issue });
  if (outcome.status !== 'started') {
    const cause = outcome.status === 'BLOCKED' && outcome.cause === 'price' ? 'price' : 'budget';
    const ask = 'ask' in outcome ? { ask: outcome.ask } : {};
    return { status: 'BLOCKED', cause, run, ...ask, why: cause === 'price' ? `nothing knows the price of utility.${job.task}` : `no budget covering ${job.issue} has room for it` };
  }
  const reserved = outcome.reserved.reduce((sum, r) => sum + r.usd, 0);
  const request = requestOf(model, job.task, text, key, o.plant);
  let answer: ReturnType<typeof answerOf>;
  try {
    const reply = await fetch(request.at, { method: 'POST', headers: request.headers, body: JSON.stringify(request.body), redirect: 'error', signal: AbortSignal.timeout(model.timeout_ms ?? 10_000) });
    const bytes = await reply.arrayBuffer();
    answer = reply.ok && bytes.byteLength <= ANSWER_BYTES ? answerOf(model.kind, JSON.parse(Buffer.from(bytes).toString('utf8'))) : undefined;
    if (!answer) throw Error(`the endpoint answered ${reply.status} with no ${model.kind} answer`);
  } catch (error) {
    await o.ledger.charge(CORE, run, 0);
    return { status: 'failed', run, why: error instanceof Error ? error.message : String(error) };
  }
  const ts = o.now();
  const data = { run, task: job.task, endpoint: model.kind, model: model.model, usage: answer.usage };
  await o.record.append(CORE, { v: 1, id: ulid(ts), kind: 'utility.called', ts, subject: run, data: data as JsonValue });
  await o.ledger.charge(CORE, run, reserved);
  return { status: 'done', text: job.task === 'title' ? firstLine(answer.text) : answer.text, run, usage: answer.usage };
}
