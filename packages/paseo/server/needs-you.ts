import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server as Http, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANSWER, ITEMS, itemOf, type AnswerInput, type Item, type Taken } from '../shared/needs-you.ts';
import { deepRoot } from './hub.ts';

interface Answer { thread_key: string; answer: string; account: string }
interface Watch { push(event: { items: Item[] }): Promise<void>; signal: AbortSignal }
export interface Handles { handle(contract: { name: string }, handler: (input: never, context: never) => unknown): void }

const KEPT = 200;
const BODY_BYTES = 1 << 20;
const LISTEN_MS = 5000;

function apiOf(): URL | undefined {
  try {
    const api = (JSON.parse(readFileSync(join(deepRoot(), 'channels.json'), 'utf8')) as { channels?: { paseo?: { api?: unknown } } }).channels?.paseo?.api;
    const url = typeof api === 'string' ? new URL(api) : undefined;
    return url?.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.port ? url : undefined;
  } catch {
    return undefined;
  }
}
function serverId(): string {
  if (process.env.PASEO_SERVER_ID?.trim()) return process.env.PASEO_SERVER_ID.trim();
  try { return readFileSync(join(process.env.PASEO_HOME ?? join(homedir(), '.paseo'), 'server-id'), 'utf8').trim(); } catch { return 'unknown'; }
}
function bodyOf(req: IncomingMessage): Promise<string> {
  return new Promise((done, failed) => {
    let text = '';
    req.setEncoding('utf8').on('data', (chunk: string) => { text += chunk; if (text.length > BODY_BYTES) req.destroy(Error('body too large')); }).on('end', () => done(text)).on('error', failed);
  });
}
function reply(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

export function needsYou(server: Handles): () => void {
  const epoch = randomUUID();
  const items = new Map<string, Item>();
  const answers: Answer[] = [];
  const answered = new Set<string>();
  const seen = new Set<string>();
  const watches = new Set<Watch>();
  const show = (watch: Watch): void => {
    const shown = [...items.values()];
    void watch.push({ items: shown }).then(() => { for (const item of shown) seen.add(item.thread_key); }, () => undefined);
  };

  server.handle(ITEMS, (_input: unknown, watch: Watch) => {
    watches.add(watch);
    watch.signal.addEventListener('abort', () => watches.delete(watch), { once: true });
    show(watch);
  });
  server.handle(ANSWER, (input: AnswerInput): Taken => {
    const item = items.get(input.thread_key);
    if (!item) return { taken: false, reason: `${input.thread_key} is no item shown here` };
    if (item.answerable !== 'answer') return { taken: false, reason: `${input.thread_key} has no answer here: ${item.summary}` };
    if (item.revision !== input.revision) return { taken: false, reason: `${input.thread_key} shows revision ${item.revision} now, not ${input.revision}` };
    if (!item.options.some((o) => o.id === input.option)) return { taken: false, reason: `${input.option} is none of ${input.thread_key}'s options` };
    const once = `${item.thread_key}#${item.revision}`;
    if (answered.has(once)) return { taken: false, reason: `${input.thread_key} is answered already` };
    answered.add(once);
    answers.push({ thread_key: item.thread_key, answer: input.option, account: serverId() });
    return { taken: true };
  });

  async function serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (req.method === 'POST' && url.pathname === '/needs-you') {
      let item: Item;
      try { item = itemOf((JSON.parse(await bodyOf(req)) as { item?: unknown }).item); } catch (e) { return reply(res, 400, { error: e instanceof Error ? e.message : String(e) }); }
      items.delete(item.thread_key);
      items.set(item.thread_key, item);
      for (const key of [...items.keys()].slice(0, Math.max(0, items.size - KEPT))) items.delete(key);
      for (const watch of watches) show(watch);
      return reply(res, 200, { ack: randomUUID() });
    }
    if (req.method === 'GET' && url.pathname === '/needs-you/answers') {
      const [at, n] = (url.searchParams.get('after') ?? '').split(':');
      const from = at === epoch ? Number(n) || 0 : 0;
      return reply(res, 200, { answers: answers.slice(from), seen: [...seen], cursor: `${epoch}:${answers.length}` });
    }
    reply(res, 404, { error: `no route ${req.method} ${url.pathname}` });
  }

  let http: Http | undefined;
  let stopped = false;
  const listen = (): void => {
    const api = apiOf();
    if (stopped || http || !api) return;
    const s = createServer((req, res) => void serve(req, res).catch(() => reply(res, 500, { error: 'failed' })));
    s.once('error', () => s.close());
    s.listen(Number(api.port), '127.0.0.1', () => { http = s; });
  };
  listen();
  const timer = setInterval(listen, LISTEN_MS);
  timer.unref();
  return () => {
    stopped = true;
    clearInterval(timer);
    http?.close();
  };
}
