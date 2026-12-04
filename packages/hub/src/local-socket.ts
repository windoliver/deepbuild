import { randomBytes } from 'node:crypto';
import { chmodSync, renameSync, rmSync, statSync } from 'node:fs';
import type { Server, Socket } from 'node:net';
import { dirname, join } from 'node:path';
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
    const scratch = join(dirname(socket), `.h${randomBytes(3).toString('hex')}`);
    try {
      await listen(server, scratch);
      chmodSync(scratch, 0o600);
      renameSync(scratch, socket);
    } catch (error) {
      rmSync(scratch, { force: true });
      throw error;
    }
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
