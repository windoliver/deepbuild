import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { listenOnlyToYou } from '../../../packages/hub/src/local-socket.ts';
import { closed, ownDirectory, scratchEntries, serverAnswering } from './helpers.ts';

const AC = '#4404.e5e28dce';

let own: ReturnType<typeof ownDirectory>;
let servers: ReturnType<typeof serverAnswering>[] = [];
const server = (name: string): ReturnType<typeof serverAnswering> => {
  const made = serverAnswering(name);
  servers.push(made);
  return made;
};
const modeAt = (path: string): number => statSync(path).mode & 0o777;

beforeEach(() => { own = ownDirectory(); servers = []; });
afterEach(async () => {
  for (const made of servers) await closed(made);
  own.remove();
});

it(`${AC} path is mode 0o600 from the moment the server is listening, on a first start and on a replacement, and no .h* scratch entry is left`, async () => {
  const seen: number[] = [];
  const noteModeOnceListening = (made: ReturnType<typeof serverAnswering>): void => {
    made.once('listening', () => { if (existsSync(own.path)) seen.push(modeAt(own.path)); });
  };
  const first = server('s1'), second = server('s2');
  noteModeOnceListening(first);
  const ino1 = await listenOnlyToYou(first, own.path);
  expect(modeAt(own.path), 'mode after a first start').toBe(0o600);
  expect(ino1, 'the returned inode is the published socket\'s').toBe(statSync(own.path).ino);
  expect(scratchEntries(own.dir), '.h* entries after a first start').toEqual([]);
  noteModeOnceListening(second);
  const ino2 = await listenOnlyToYou(second, own.path);
  expect(modeAt(own.path), 'mode after a replacement').toBe(0o600);
  expect(ino2, 'the returned inode is the replacement\'s').toBe(statSync(own.path).ino);
  expect(scratchEntries(own.dir), '.h* entries after a replacement').toEqual([]);
  expect(seen.filter((mode) => mode !== 0o600).map((mode) => mode.toString(8)), 'modes other than 600 seen at path while a server was already listening').toEqual([]);
  expect(readdirSync(own.dir), 'the directory holds the canonical socket alone').toEqual(['hub.sock']);
}, 60_000);

it(`${AC} a start that fails, at bind in a directory that does not exist or at publishing over a directory, rejects and leaves no .h* scratch entry`, async () => {
  const missing = join(own.dir, 'gone', 'hub.sock');
  await expect(listenOnlyToYou(server('unbound'), missing)).rejects.toThrow();
  expect(readdirSync(own.dir), 'entries after a bind in a missing directory').toEqual([]);
  mkdirSync(own.path);
  await expect(listenOnlyToYou(server('unpublished'), own.path)).rejects.toThrow();
  expect(scratchEntries(own.dir), '.h* entries after publishing over a directory failed').toEqual([]);
  expect(readdirSync(own.dir), 'the directory at path is all that remains').toEqual(['hub.sock']);
}, 60_000);
