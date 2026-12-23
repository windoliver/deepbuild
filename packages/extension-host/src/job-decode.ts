import { createServer } from 'node:http';
import { join } from 'node:path';
import { onLoopback } from './host-shared.js';

const NAME = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;

export type Decode = (path: string, out: string) => Promise<unknown>;

export async function decodeService(folder: string, decode: Decode): Promise<{ via: string; close(): Promise<void> }> {
  const server = createServer((asked, answer) => {
    const name = asked.method === 'POST' && asked.url?.startsWith('/decode/') ? asked.url.slice('/decode/'.length) : '';
    const send = (status: number, body: unknown) => {
      answer.writeHead(status, { 'content-type': 'application/json' });
      answer.end(JSON.stringify(body));
    };
    asked.resume();
    if (!NAME.test(name)) return send(400, { error: 'POST /decode/<name> decodes a file the tool wrote in its outputs\' folder, by its plain name' });
    decode(join(folder, name), join(folder, `${name}.frames`)).then((reply) => send(200, reply), (e: Error) => send(503, { error: e.message }));
  });
  return onLoopback(server);
}
