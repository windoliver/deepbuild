import { existsSync, statSync } from 'node:fs';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { listenOnlyToYou } from '../../../packages/hub/src/local-socket.ts';
import { answerAt, closed, ownDirectory, serverAnswering } from './helpers.ts';

const AC = '#4404.99973735';

let own: ReturnType<typeof ownDirectory>;
const s1 = () => serverAnswering('s1');
let servers: ReturnType<typeof s1>[] = [];

beforeEach(() => { own = ownDirectory(); servers = []; });
afterEach(async () => {
  for (const server of servers) await closed(server);
  own.remove();
});

async function replacedThenFirstClosed(): Promise<number> {
  const first = serverAnswering('s1'), second = serverAnswering('s2');
  servers.push(first, second);
  await listenOnlyToYou(first, own.path);
  const ino2 = await listenOnlyToYou(second, own.path);
  await closed(first);
  return ino2;
}

it(`${AC} after s2 replaces s1 at path, s1.close() leaves path on disk with s2's inode`, async () => {
  const ino2 = await replacedThenFirstClosed();
  expect(existsSync(own.path), 'path is still on disk after s1.close()').toBe(true);
  expect(statSync(own.path).ino, 'path holds the inode listenOnlyToYou(s2, path) returned').toBe(ino2);
}, 60_000);

it(`${AC} after s2 replaces s1 at path and s1.close() runs, a new client connecting to path reaches s2`, async () => {
  await replacedThenFirstClosed();
  const answer = await answerAt(own.path).catch((error: NodeJS.ErrnoException) => `no connection: ${error.code}`);
  expect(answer, 'a new connection to path is answered by s2').toBe('s2');
}, 60_000);
