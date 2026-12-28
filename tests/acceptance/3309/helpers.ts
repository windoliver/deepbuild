import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { parseObject, type Hub, type Line } from '../83/helpers.ts';

export const SIBLING = '#3309.5263c09a';
export const NOTE = '#3309.c730ec7c';
export const PROMISE = '#3309.c1997961';

export const tag = (n = 4) => randomBytes(n).toString('hex');

export function noteFromApp(hub: Hub, session: string, text: string, request: string, timeoutMs = 30_000): Promise<Line> {
  const token = readFileSync(join(hub.root, 'app', 'hub.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a hub that never answers session.note is BLOCKED, not a hang
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: no reply to session.note within ${timeoutMs} ms`)); }, timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(Error(`BLOCKED: session.note couldn't reach the hub: ${String(error)}`)); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = parseObject(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'app', token })}\n`);
        } else if (step === 1 && (line?.role !== undefined || line?.error !== undefined)) {
          if (line.role !== 'app') { clearTimeout(timer); sock.destroy(); reject(Error(`BLOCKED: the hub refused the app hello: ${JSON.stringify(line)}`)); return; }
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 'note#1', method: 'session.note', params: { session, text, request } })}\n`);
        } else if (step === 2 && line?.id === 'note#1') {
          clearTimeout(timer);
          sock.destroy();
          if (line.error || line.result?.request !== request) reject(Error(`BLOCKED: the hub didn't take the note (request ${request}): ${JSON.stringify(line)}`));
          else resolve(line.result as Line);
        }
      }
    });
  });
}

export class HeldForge {
  seenAt: number | undefined;
  releasedAt: number | undefined;
  readonly paths: string[] = [];
  private seenWaiters: (() => void)[] = [];
  private releaseNow: (() => void) | undefined;
  private readonly released: Promise<void>;
  private constructor(private readonly server: http.Server, readonly url: string, readonly held: string) {
    this.released = new Promise<void>((resolve) => { this.releaseNow = resolve; });
  }
  static async start(held: string): Promise<HeldForge> {
    let forge: HeldForge | undefined;
    const server = http.createServer((req, res) => void forge!.handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    forge = new HeldForge(server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`, held);
    return forge;
  }
  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const path = new URL(req.url ?? '/', this.url).pathname;
    this.paths.push(`${req.method ?? 'GET'} ${path}`);
    for await (const _ of req) { }
    if (path === this.held && this.releasedAt === undefined) {
      this.seenAt ??= Date.now();
      for (const w of this.seenWaiters.splice(0)) w();
      await this.released;
    }
    if (!res.destroyed) {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ message: 'Not Found' }));
    }
  }
  seen(timeoutMs: number): Promise<boolean> {
    if (this.seenAt !== undefined) return Promise.resolve(true);
    return new Promise((resolve) => {
      // deadline: a read the hub never sends ends the wait as not seen, which the test reports as BLOCKED
      const timer = setTimeout(() => resolve(false), timeoutMs);
      this.seenWaiters.push(() => { clearTimeout(timer); resolve(true); });
    });
  }
  release(): void {
    if (this.releasedAt !== undefined) return;
    this.releasedAt = Date.now();
    this.releaseNow!();
  }
  async close(): Promise<void> {
    this.release();
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

export function hookChildren(parent: number, args: string): number[] {
  const out = execFileSync('/bin/ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8' });
  return out.split('\n').flatMap((row) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(row);
    return m && Number(m[2]) === parent && /deep-hook/.test(m[3]!) && m[3]!.trimEnd().endsWith(args) ? [Number(m[1])] : [];
  });
}
