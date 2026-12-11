import type { ClientRequest, IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Worker } from 'node:worker_threads';
import type { ServiceAt } from './host-types.js';

export const IMAGES = 'images@1';
export interface ImageAsk { prompt: string; size: [number, number]; seed: number; steps?: number }
export type ImageCost = { gpu_hours: number; host: string } | { usd: number };
export type Pictured =
  | { png: Uint8Array; b64: Uint8Array; pixels: string; made: { model: string; cost: ImageCost } }
  | { blocked: { model: string; reason: string; redirect?: string }; case: 'timeout' | 'unreachable' | 'redirect' }
  | { refused: string }
  | { failed: string };
export type Posted = { status: number; location?: string; body: Buffer } | { failure: 'timeout' | 'unreachable'; detail: string } | { over: number };
type Read = { png: Uint8Array; b64: Uint8Array; pixels: string } | { refused: string } | { failed: string };

const LOOPBACK = /^(127(\.\d{1,3}){3}|::1|localhost)$/;
const ASK_BYTES = 65_536;
const KEEP_ALIVE_MS = 20_000;
export const loopback = (url: URL): boolean => LOOPBACK.test(url.hostname.replace(/^\[|\]$/g, ''));

export async function post(at: ServiceAt | URL, path: string, headers: Record<string, string>, body: string, ms: number, cap: number): Promise<Posted> {
  const [{ request: plainRequest }, { request: tlsRequest }] = await Promise.all([import('node:http'), import('node:https')]);
  return new Promise((resolve) => {
    let settled = false;
    let req: ClientRequest | undefined;
    const settle = (out: Posted): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(out);
      if (!('status' in out)) req?.destroy();
    };
    const answered = (res: IncomingMessage): void => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      res.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > cap) settle({ over: cap });
        else chunks.push(chunk);
      });
      res.on('end', () => settle({ status: res.statusCode ?? 0, ...(typeof res.headers.location === 'string' && { location: res.headers.location }), body: Buffer.concat(chunks) }));
      res.on('close', () => settle({ failure: 'unreachable', detail: 'its answer was cut short' }));
    };
    const timer = setTimeout(() => settle({ failure: 'timeout', detail: `no answer within ${ms / 1000} s` }), ms);
    req = at instanceof URL
      ? tlsRequest({ hostname: at.hostname.replace(/^\[|\]$/g, ''), port: at.port || 443, method: 'POST', path, headers }, answered)
      : plainRequest({ ...at, method: 'POST', path, headers }, answered);
    req.on('error', (error) => settle({ failure: 'unreachable', detail: error.message }));
    req.end(body);
  });
}

export class ImageReader {
  private worker: Worker | undefined;
  private next = 0;
  private readonly waiting = new Map<number, (read: Read) => void>();

  read(body: Buffer, size: [number, number], max: number, any: boolean): Promise<Read> {
    const worker = this.worker ?? this.start();
    const id = ++this.next;
    const bytes = body.byteOffset === 0 && body.byteLength === body.buffer.byteLength ? new Uint8Array(body.buffer) : new Uint8Array(body);
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      worker.postMessage({ id, body: bytes, width: size[0], height: size[1], max, any }, [bytes.buffer as ArrayBuffer]);
    });
  }

  private start(): Worker {
    const worker = new Worker(new URL(import.meta.url.endsWith('.ts') ? './image-worker.ts' : './image-worker.js', import.meta.url), { execArgv: [] });
    worker.unref();
    worker.on('message', ({ id, ...read }: { id: number } & Read) => {
      const done = this.waiting.get(id);
      this.waiting.delete(id);
      done?.(read);
    });
    worker.on('error', (error) => {
      this.worker = undefined;
      for (const done of this.waiting.values()) done({ failed: `the media worker stopped: ${error.message}` });
      this.waiting.clear();
    });
    this.worker = worker;
    return worker;
  }
}

function askOf(text: string): ImageAsk | string {
  let a: Partial<ImageAsk>;
  try { a = JSON.parse(text) as Partial<ImageAsk>; } catch { return 'the ask is no JSON'; }
  const whole = (n: unknown, least: number): boolean => Number.isSafeInteger(n) && (n as number) >= least;
  if (typeof a.prompt !== 'string' || !Array.isArray(a.size) || a.size.length !== 2 || !a.size.every((n) => whole(n, 1)) || !whole(a.seed, 0) || (a.steps !== undefined && !whole(a.steps, 1))) {
    return 'an ask is {prompt, size: [w, h], seed, steps?}';
  }
  return { prompt: a.prompt, size: [a.size[0]!, a.size[1]!], seed: a.seed!, ...(a.steps !== undefined && { steps: a.steps }) };
}

export async function imageProxy(name: string, sizes: [number, number][], serve: (ask: ImageAsk) => Promise<Pictured>): Promise<{ via: string; close(): Promise<void> }> {
  const { createServer } = await import('node:http');
  const server = createServer((asked, answer) => {
    answer.writeHead(asked.method === 'POST' && asked.url === '/images' ? 200 : 404, { 'content-type': 'application/json' });
    const alive = setInterval(() => answer.write(' '), KEEP_ALIVE_MS);
    answer.on('close', () => clearInterval(alive));
    const reply = (said: object | Buffer): void => {
      clearInterval(alive);
      answer.end(Buffer.isBuffer(said) ? said : JSON.stringify(said));
    };
    if (answer.statusCode === 404) return reply({ failed: 'the image proxy takes POST /images alone' });
    const chunks: Buffer[] = [];
    let size = 0;
    asked.on('data', (chunk: Buffer) => { size += chunk.length; if (size <= ASK_BYTES) chunks.push(chunk); });
    asked.on('end', () => void (async () => {
      const ask = size > ASK_BYTES ? `the ask is over ${ASK_BYTES} bytes` : askOf(Buffer.concat(chunks).toString('utf8'));
      if (typeof ask === 'string') return reply({ refused: ask });
      const [w, h] = ask.size;
      if (!sizes.some(([sw, sh]) => sw === w && sh === h)) return reply({ refused: `size: ${name} makes ${sizes.map(([sw, sh]) => `${sw}x${sh}`).join(', ')}, not ${w}x${h}` });
      const got = await serve(ask);
      if ('png' in got) return reply(Buffer.concat([Buffer.from('{"b64_json":"'), got.b64, Buffer.from(`","model":${JSON.stringify(got.made.model)},"cost":${JSON.stringify(got.made.cost)}}`)]));
      return reply('blocked' in got ? { blocked: got.blocked } : got);
    })().catch((error: unknown) => reply({ failed: error instanceof Error ? error.message : String(error) })));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  return {
    via: `127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}
