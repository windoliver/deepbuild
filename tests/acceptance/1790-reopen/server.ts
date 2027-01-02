import { readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { arr, obj, str, type JsonValue } from '../138/helpers.ts';
import type { Certs } from '../309/helpers.ts';

export const PACK_FOLDERS = ['shelf-1.2.0', 'study-1.0.0', 'lamp-1.0.0'] as const;
const UNREACHABLE_ORIGIN = 'https://assets.invalid';

export interface PackServer { port: number; socket: string; requests: string[]; files: Map<string, Buffer>; close(): Promise<void> }

const listening = (server: Server, at: number | string): Promise<void> => new Promise((resolve, reject) => {
  server.once('error', reject);
  if (typeof at === 'number') server.listen(at, '127.0.0.1', resolve);
  else server.listen(at, resolve);
});

const closed = (server: Server): Promise<void> => new Promise((resolve) => {
  server.close(() => resolve());
  server.closeAllConnections();
});

export async function startPackServer(certs: Certs, socket: string): Promise<PackServer> {
  const requests: string[] = [];
  const files = new Map<string, Buffer>();
  const answer = (request: IncomingMessage, response: ServerResponse): void => {
    const path = request.url ?? '';
    requests.push(`${request.method ?? ''} ${path}`);
    const bytes = files.get(path);
    if (bytes) response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': bytes.length }).end(bytes);
    else response.writeHead(404).end();
  };
  const tls = { cert: readFileSync(certs.cert), key: readFileSync(certs.key) };
  const onThePort = createServer(tls, answer);
  const onTheSocket = createServer(tls, answer);
  await listening(onThePort, 0);
  await listening(onTheSocket, socket);
  const { port } = onThePort.address() as AddressInfo;
  return { port, socket, requests, files, close: async () => { await Promise.all([closed(onThePort), closed(onTheSocket)]); } };
}

export function servePacksFrom(server: PackServer, packsRoot: string): void {
  for (const folder of PACK_FOLDERS) {
    const file = join(packsRoot, folder, 'pack.json');
    const text = readFileSync(file, 'utf8').replaceAll(UNREACHABLE_ORIGIN, `https://127.0.0.1:${server.port}`);
    const manifest = obj(JSON.parse(text) as JsonValue, `${folder}: pack.json`);
    manifest['id'] = `acme/${str(manifest['name'], `${folder}: name`)}`;
    writeFileSync(file, JSON.stringify(manifest, null, 2));
    for (const row of arr(manifest['assets'] ?? [], `${folder}: assets`)) {
      const asset = obj(row, `${folder}: an asset`);
      const path = str(asset['path'], `${folder}: an asset's path`);
      server.files.set(new URL(str(asset['url'], `${folder}: ${path}'s url`)).pathname, readFileSync(join(packsRoot, folder, path)));
    }
  }
}
