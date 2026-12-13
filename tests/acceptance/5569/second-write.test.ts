import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { TEST_MS, frame, inFolder, servers, stand, steps, type Obj } from './helpers.ts';

const NAMES = ['probe-one', 'probe-two', 'probe-three'];

async function threeWrites(file: string, made: () => void): Promise<void> {
  const hub = stand(servers(file), [file]);
  expect(hub.pushes.subscribeAgents('app:4')).toEqual({ subscribed: true, agents: { servers: [] } });
  try {
    const step = steps(hub);
    made();
    const written: Obj = {};
    for (const name of NAMES) {
      written[name] = {};
      await step(`${name} is pushed`, () => writeFileSync(file, JSON.stringify(written)), frame('app:4', { servers: Object.keys(written) }));
    }
  } finally {
    hub.pushes.unsubscribe('app:4');
  }
}

it('#5569.7eb1029c an agents file made with its folder after the subscribe is pushed on all three writes, the write right after the first push included', async () => {
  await inFolder(async (dir) => {
    await threeWrites(join(dir, 'agents', 'servers.json'), () => mkdirSync(join(dir, 'agents')));
  });
}, TEST_MS);

it('#5569.7eb1029c an agents file made in a folder that existed at the subscribe is pushed on all three writes, the write right after the first push included', async () => {
  await inFolder(async (dir) => {
    mkdirSync(join(dir, 'agents'));
    await threeWrites(join(dir, 'agents', 'servers.json'), () => undefined);
  });
}, TEST_MS);
