import { setTimeout as pause } from 'node:timers/promises';
import type { JsonValue } from '@deepbuild/contracts';
import type { ModelAnswer, ModelFailure, ModelFill, ModelJob } from '@deepbuild/conformance';
import type { LeaseTable } from '@deepbuild/leases';
import { ulid, type RecordStore } from '@deepbuild/record';
import { dependents } from './compose.js';
import { CORE, heldToKit, message } from './host-shared.js';
import type { Entry, Ext, RegisteredModel, ServiceAt } from './host-types.js';

export const MODEL = 'model@1';
const MODEL_NAME = /^[a-z][a-z0-9-]*$/;
const REPLY_BYTES = 1024 * 1024;
const RESULT_CAP = 8192;
const NAMES_MS = 5000;
const LEASE_RETRY_MS = 250;
const HOUR_MS = 3_600_000;

export interface ModelService { piece: string; model: string; endpoint: string; host: string | null; keyed: boolean }
export interface ModelReach {
  open(service: ModelService): Promise<{ at: ServiceAt } | { refused: string }>;
  gpus(host: string | null): Promise<string[]>;
}
export interface ServedJob { job: string; result?: string; failed?: string }
type Basis = 'reported' | 'estimated';
interface Completed { content: string; model: { name: string; basis: Basis }; usage: { input: number; output: number; basis: Basis } }
interface Failed { failure: ModelFailure; detail: string }
interface Leased { leases: string[]; devices: number; at: number }
interface ModelsOptions {
  record: RecordStore; now(): number; leases: LeaseTable | undefined; reach: ModelReach | undefined;
  key(piece: string, secret: string): Promise<string | undefined>;
}

const JOB_ANSWER: JsonValue = { type: 'object', properties: { value: {}, cites: { type: 'array', items: { type: 'string' } } }, required: ['value', 'cites'], additionalProperties: false };
const CAUSES: Record<ModelFailure, string> = { timed_out: 'timed_out', refused: 'refusal', unreachable: 'unknown', unreadable: 'unknown' };
const tokens = (text: string): number => Math.ceil(text.length / 4);
const counted = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const basePath = (endpoint: string): string => new URL(endpoint).pathname.replace(/\/+$/, '');
const overdue = (deadline: number): Failed => ({ failure: 'timed_out', detail: `no answer within ${deadline} ms` });

async function send(at: ServiceAt, method: 'GET' | 'POST', path: string, headers: Record<string, string>, body: string | undefined, ms: number): Promise<{ status: number; text: string } | Failed> {
  const { request } = await import('node:http');
  return new Promise((resolve) => {
    let settled = false;
    const settle = (out: { status: number; text: string } | Failed): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(out);
      if ('failure' in out) req.destroy();
    };
    const req = request({ ...at, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      res.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > REPLY_BYTES) settle({ failure: 'unreadable', detail: `its reply is over ${REPLY_BYTES} bytes` });
        else chunks.push(chunk);
      });
      res.on('end', () => settle({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('close', () => settle({ failure: 'unreachable', detail: 'its reply was cut short' }));
    });
    const timer = setTimeout(() => settle(overdue(ms)), ms);
    req.on('error', (error) => settle({ failure: 'unreachable', detail: error.message }));
    req.end(body);
  });
}

export class Models {
  constructor(private readonly o: ModelsOptions) {}

  private async headers(piece: string, model: RegisteredModel): Promise<Record<string, string>> {
    const key = model.secret === null ? undefined : await this.o.key(piece, model.secret);
    return { host: new URL(model.endpoint).host, 'content-type': 'application/json', ...(key === undefined ? {} : { authorization: `Bearer ${key}` }) };
  }

  async register(ext: Ext, args: unknown[], loaded: Ext[]): Promise<null> {
    const id = ext.entry.id;
    const [name, endpoint, host] = args;
    if (typeof name !== 'string' || !MODEL_NAME.test(name)) throw Error(`deep.registerModel takes the model's name first, one lower-case word, not ${JSON.stringify(name)}`);
    if (typeof endpoint !== 'string' || !URL.canParse(endpoint)) throw Error(`deep.registerModel: ${name}'s endpoint is the URL its API answers at, not ${JSON.stringify(endpoint)}`);
    if (host !== undefined && (typeof host !== 'string' || !host)) throw Error(`deep.registerModel: ${name}'s host is a name your SSH config gives, not ${JSON.stringify(host)}`);
    const declared = (ext.manifest.models ?? []).find((m) => m.name === name);
    if (!declared) throw Error(`deep.registerModel: ${name} isn't a model ${id}'s manifest declares, so no kit held it`);
    const owner = loaded.find((e) => e.entry.id !== id && e.models.has(name));
    if (owner) throw Error(`the model ${name} is already registered by ${owner.entry.id}`);
    const model = await this.open(id, { name, endpoint, host: host ?? null, secret: declared.secret ?? null });
    if (model.refused !== undefined && ext.mode !== 'conformance') throw Error(`deep.registerModel: ${name} isn't opened: ${model.refused}`);
    ext.models.set(name, model);
    return null;
  }

  async kitted(piece: string, run: string | null, models: RegisteredModel[]): Promise<string[]> {
    const reasons: string[] = [];
    for (const model of models) {
      if (model.refused !== undefined) reasons.push(`its model ${model.name} isn't opened: ${model.refused}`);
      else reasons.push(...await heldToKit(MODEL, `model ${model.name}`, (revision) => this.fill(piece, run, model, revision)));
    }
    return reasons;
  }

  async serve(piece: string, name: string, prompt: string, deadline: number, loaded: Ext[]): Promise<ServedJob | undefined> {
    const provider = loaded.find((e) => e.live && e.models.has(name));
    if (!provider) return undefined;
    const ran = await this.run(piece, loaded.find((e) => e.entry.id === piece)?.run ?? null, provider.models.get(name)!, prompt, deadline);
    await this.used(piece, provider.entry.id);
    return ran;
  }

  async reopens(edges: Map<string, string[]>, provider: string, renewed: boolean, installed: Readonly<Record<string, Entry>>): Promise<string[]> {
    const jobbed = renewed ? (await this.users(provider)).filter((user) => installed[user]) : [];
    return [...new Set([...dependents(edges, provider), ...jobbed, ...jobbed.flatMap((user) => dependents(edges, user))])].filter((piece) => piece !== provider).sort();
  }

  private async open(piece: string, model: RegisteredModel): Promise<RegisteredModel> {
    const reach = this.o.reach;
    if (!reach) return { ...model, refused: 'this hub reaches no model service' };
    const keyed = model.secret !== null && (await this.o.key(piece, model.secret)) !== undefined;
    const opened = await reach.open({ piece, model: model.name, endpoint: model.endpoint, host: model.host, keyed });
    if ('refused' in opened) return { ...model, refused: opened.refused };
    const listed = await send(opened.at, 'GET', `${basePath(model.endpoint)}/models`, await this.headers(piece, model), undefined, NAMES_MS);
    let served = model.name;
    if (!('failure' in listed) && listed.status === 200) {
      try {
        const first = (JSON.parse(listed.text) as { data?: { id?: unknown }[] }).data?.[0]?.id;
        if (typeof first === 'string' && first) served = first;
      } catch { served = model.name; }
    }
    return { ...model, at: opened.at, served };
  }

  private async complete(piece: string, model: RegisteredModel, prompt: string, schema: JsonValue, deadline: number): Promise<Completed | Failed> {
    if (!model.at) return { failure: 'unreachable', detail: model.refused ?? 'its service was never opened' };
    const served = model.served ?? model.name;
    const body = JSON.stringify({ model: served, messages: [{ role: 'user', content: prompt }], response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } }, stream: false });
    const reply = await send(model.at, 'POST', `${basePath(model.endpoint)}/chat/completions`, await this.headers(piece, model), body, deadline);
    if ('failure' in reply) return reply;
    if (reply.status < 200 || reply.status > 299) return { failure: 'refused', detail: `HTTP ${reply.status}` };
    let said: { model?: unknown; choices?: { message?: { content?: unknown } }[]; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
    try { said = JSON.parse(reply.text) as typeof said; } catch (error) { return { failure: 'unreadable', detail: `its reply is not JSON: ${message(error)}` }; }
    const content = said?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return { failure: 'unreadable', detail: 'its reply holds no choices[0].message.content' };
    const reported = counted(said.usage?.prompt_tokens) && counted(said.usage?.completion_tokens);
    return {
      content,
      model: typeof said.model === 'string' && said.model ? { name: said.model, basis: 'reported' } : { name: served, basis: 'estimated' },
      usage: reported ? { input: said.usage!.prompt_tokens as number, output: said.usage!.completion_tokens as number, basis: 'reported' } : { input: tokens(prompt), output: tokens(content), basis: 'estimated' },
    };
  }

  private async asked(piece: string, run: string | null, model: RegisteredModel, prompt: string, schema: JsonValue, deadline: number): Promise<{ held: Leased | Failed; out: Completed | Failed }> {
    const from = Date.now();
    const held = await this.lease(piece, run, model.host, deadline);
    if ('failure' in held) return { held, out: held };
    const left = deadline - (Date.now() - from);
    const out = left > 0 ? await this.complete(piece, model, prompt, schema, left) : overdue(deadline);
    return { held, out: 'failure' in out || Date.now() - from < deadline ? out : overdue(deadline) };
  }

  private async lease(piece: string, run: string | null, host: string | null, deadline: number): Promise<Leased | Failed> {
    const table = this.o.leases;
    if (!table || !this.o.reach) return { failure: 'refused', detail: 'this hub has no lease table, so no job runs under a GPU lease' };
    const on = host ?? 'local';
    const keys = await this.o.reach.gpus(host);
    if (!keys.length) return { leases: [], devices: 0, at: this.o.now() };
    const needs = keys.map((key) => ({ resource: { host: on, kind: 'gpu', key }, mode: 'shared' as const }));
    const until = Date.now() + deadline;
    for (;;) {
      const asked = await table.ask({ holder: `ext:${piece}`, ...(run === null ? {} : { run }) }, needs);
      if (asked.status === 'granted') return { leases: asked.leases.map((l) => l.id), devices: keys.length, at: this.o.now() };
      if (asked.status === 'BLOCKED') return { failure: 'refused', detail: `no GPU lease on ${on}: ${asked.message}` };
      if (Date.now() + LEASE_RETRY_MS > until) return { failure: 'timed_out', detail: `no GPU lease on ${on} within ${deadline} ms: ${asked.message}` };
      await pause(LEASE_RETRY_MS);
    }
  }
  private async release(leases: string[], proof: string[]): Promise<void> {
    for (const lease of leases) await this.o.leases!.release(lease, proof);
  }

  private fill(piece: string, run: string | null, model: RegisteredModel, revision: number): ModelFill {
    return {
      slot: MODEL, revision, name: model.name,
      answer: async (job: ModelJob): Promise<ModelAnswer> => {
        const { held, out } = await this.asked(piece, run, model, job.prompt, job.schema, job.deadline);
        if (!('failure' in held)) await this.release(held.leases, []);
        if ('failure' in out) return out;
        let value: JsonValue = out.content;
        try { value = JSON.parse(out.content) as JsonValue; } catch { value = out.content; }
        return { value, model: out.model, usage: out.usage };
      },
    };
  }

  private async run(piece: string, run: string | null, model: RegisteredModel, prompt: string, deadline: number): Promise<ServedJob> {
    const from = this.o.now();
    const job = `run:${ulid(from)}`;
    const { held, out } = await this.asked(piece, run, model, prompt, JOB_ANSWER, deadline);
    const to = this.o.now();
    const ended = ulid(to);
    const cost_gpu_hours = 'failure' in held ? 0 : (held.devices * (to - held.at)) / HOUR_MS;
    await this.o.record.append(CORE, {
      v: 3, id: ended, kind: 'job.ended', subject: job, ts: to,
      data: 'failure' in out ? { job, state: 'finished', cause: CAUSES[out.failure], cost_gpu_hours, from, to } : {
        job, state: 'finished', model: out.model.name, usage: { input: out.usage.input, cached: 0, output: out.usage.output }, cost_gpu_hours, from, to,
        result: [...out.content].slice(0, RESULT_CAP).join(''),
      },
    });
    if (!('failure' in held)) await this.release(held.leases, [ended]);
    if ('failure' in out) return { job, failed: `the model ${model.name} ${out.failure === 'timed_out' ? 'timed out' : `is ${out.failure}`}: ${out.detail}` };
    return { job, result: out.content };
  }

  private async users(provider: string): Promise<string[]> {
    const rows = (await this.o.record.raw("SELECT data FROM events WHERE kind = 'composition.used' AND json_extract(data, '$.interface') = ? AND json_extract(data, '$.provider') = ? ORDER BY log_pos", [MODEL, provider])) as { data: string }[];
    return [...new Set(rows.map((r) => (JSON.parse(r.data) as { user: string }).user))];
  }
  private async used(user: string, provider: string): Promise<void> {
    if ((await this.users(provider)).includes(user)) return;
    const now = this.o.now();
    await this.o.record.append(CORE, { v: 1, id: ulid(now), kind: 'composition.used', ts: now, data: { user, interface: MODEL, provider } });
  }
}
