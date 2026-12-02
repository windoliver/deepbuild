import { chmodSync, rmSync, statSync } from 'node:fs';
import type { Server, Socket } from 'node:net';
import { ownPipe } from '@deepbuild/supervisor';
import { endpoint } from './paths.js';

type Accept = (socket: Socket) => void;

async function listen(server: Server, at: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(at, () => { server.off('error', reject); resolve(); });
  });
}

export async function listenOnlyToYou(server: Server, socket: string): Promise<number> {
  const at = endpoint(socket);
  if (at === socket) {
    rmSync(socket, { force: true });
    await listen(server, at);
    chmodSync(socket, 0o600);
    return statSync(socket).ino;
  }
  const accepts = server.listeners('connection') as Accept[];
  const dropUntilLimited: Accept = (early) => { early.destroy(); };
  server.removeAllListeners('connection').on('connection', dropUntilLimited);
  await listen(server, at);
  await ownPipe(at);
  server.off('connection', dropUntilLimited);
  for (const accept of accepts) server.on('connection', accept);
  return 0;
}
