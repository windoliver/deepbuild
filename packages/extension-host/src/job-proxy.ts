import { createServer, request as plainRequest, type IncomingHttpHeaders } from 'node:http';
import { request as tlsRequest } from 'node:https';
import type { AddressInfo } from 'node:net';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const TEXT = /json|text|xml|urlencoded/i;
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'proxy-authorization', 'proxy-authenticate']);

function scrubbedHeaders(headers: IncomingHttpHeaders, secret: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined || HOP.has(name)) continue;
    out[name] = Array.isArray(value) ? value.map((v) => v.split(secret).join('[secret]')) : value.split(secret).join('[secret]');
  }
  return out;
}

export interface SecretProxy { via: string; close(): Promise<void> }

export async function secretProxy(provider: string, secret: string): Promise<SecretProxy> {
  const at = provider.lastIndexOf(':');
  const hostname = provider.slice(0, at).replace(/^\[|\]$/g, '');
  const port = Number(provider.slice(at + 1));
  const send = LOOPBACK.has(provider.slice(0, at)) ? plainRequest : tlsRequest;
  const server = createServer((asked, answer) => {
    const headers = { ...Object.fromEntries(Object.entries(asked.headers).filter(([name]) => !HOP.has(name))), host: provider, authorization: `Bearer ${secret}` };
    const out = send({ hostname, port, method: asked.method, path: asked.url, headers }, (reply) => {
      const status = reply.statusCode ?? 502;
      const replyHeaders = scrubbedHeaders(reply.headers, secret);
      if (!TEXT.test(String(reply.headers['content-type'] ?? ''))) {
        answer.writeHead(status, replyHeaders);
        reply.pipe(answer);
        return;
      }
      const chunks: Buffer[] = [];
      reply.on('data', (c: Buffer) => chunks.push(c));
      reply.on('end', () => {
        const body = Buffer.from(Buffer.concat(chunks).toString('utf8').split(secret).join('[secret]'), 'utf8');
        delete replyHeaders['content-length'];
        answer.writeHead(status, { ...replyHeaders, 'content-length': String(body.length) });
        answer.end(body);
      });
      reply.on('error', () => answer.destroy());
    });
    out.on('error', (e) => {
      if (answer.headersSent) return void answer.destroy();
      answer.writeHead(502, { 'content-type': 'application/json' });
      answer.end(JSON.stringify({ error: `${provider} can't be reached: ${e.message.split(secret).join('[secret]')}` }));
    });
    asked.pipe(out);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const { port: open } = server.address() as AddressInfo;
  return {
    via: `127.0.0.1:${open}`,
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}
