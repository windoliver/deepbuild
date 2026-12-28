import { randomUUID } from 'node:crypto';
import { call, type Reply } from './client.js';

const CUT = 'the hub closed the connection before it answered';

export async function write(socket: string, token: string, method: string, params: Record<string, unknown>, peer?: { pid: number; start: string }): Promise<Reply> {
  const sent = { ...params, request: randomUUID() };
  return call(socket, token, method, sent, peer).catch((error: unknown) => {
    if (error instanceof Error && error.message === CUT) return call(socket, token, method, sent, peer);
    throw error;
  });
}
