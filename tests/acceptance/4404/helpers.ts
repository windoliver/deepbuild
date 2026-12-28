import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { connect, createServer, type Server } from 'node:net';
import { join } from 'node:path';

export function ownDirectory(): { dir: string; path: string; remove: () => void } {
  const dir = mkdtempSync('/tmp/h4404-');
  return { dir, path: join(dir, 'hub.sock'), remove: () => rmSync(dir, { recursive: true, force: true }) };
}

export function serverAnswering(name: string): Server {
  return createServer((client) => {
    client.on('error', () => {});
    client.end(name);
  });
}

export async function closed(server: Server): Promise<void> {
  if (!server.listening) return;
  await new Promise<void>((resolve) => { server.close(() => resolve()); });
}

export async function answerAt(path: string): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const client = connect(path);
    let answer = '';
    client.setEncoding('utf8');
    client.on('data', (chunk: string) => { answer += chunk; });
    client.once('error', reject);
    client.once('end', () => { resolve(answer); });
  });
}

export const scratchEntries = (dir: string): string[] => readdirSync(dir).filter((name) => name.startsWith('.h'));

export const nextTurn = async (): Promise<void> => { await new Promise<void>((resolve) => { setImmediate(resolve); }); };
