import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { TEST_MS, frame, inFolder, servers, stand, steps } from './helpers.ts';

const list = (...names: string[]): string => JSON.stringify(Object.fromEntries(names.map((name) => [name, {}])));

it('#5569.d2c24464 a watched agents file replaced by a rename is pushed, and so is the next write to the file that replaced it', async () => {
  await inFolder(async (dir) => {
    const file = join(dir, 'servers.json');
    writeFileSync(file, list('probe-one'));
    const hub = stand(servers(file), [file]);
    expect(hub.pushes.subscribeAgents('app:1')).toEqual({ subscribed: true, agents: { servers: ['probe-one'] } });
    try {
      const step = steps(hub);
      await step('the replacement is pushed', () => {
        writeFileSync(join(dir, 'servers.json.new'), list('probe-one', 'probe-two'));
        renameSync(join(dir, 'servers.json.new'), file);
      }, frame('app:1', { servers: ['probe-one', 'probe-two'] }));
      await step('the write after the replacement is pushed', () => writeFileSync(file, list('probe-one', 'probe-two', 'probe-three')), frame('app:1', { servers: ['probe-one', 'probe-two', 'probe-three'] }));
    } finally {
      hub.pushes.unsubscribe('app:1');
    }
  });
}, TEST_MS);

it('#5569.d2c24464 a watched agents file removed is pushed, then made again is pushed, and so is its next write', async () => {
  await inFolder(async (dir) => {
    const file = join(dir, 'servers.json');
    writeFileSync(file, list('probe-one'));
    const hub = stand(servers(file), [file]);
    expect(hub.pushes.subscribeAgents('app:2')).toEqual({ subscribed: true, agents: { servers: ['probe-one'] } });
    try {
      const step = steps(hub);
      await step('the removal is pushed', () => rmSync(file), frame('app:2', { servers: [] }));
      await step('the file made again is pushed', () => writeFileSync(file, list('probe-two')), frame('app:2', { servers: ['probe-two'] }));
      await step('the next write is pushed', () => writeFileSync(file, list('probe-two', 'probe-three')), frame('app:2', { servers: ['probe-two', 'probe-three'] }));
    } finally {
      hub.pushes.unsubscribe('app:2');
    }
  });
}, TEST_MS);

it('#5569.d2c24464 a watched program installed under a folder made after the subscribe, then replaced, then removed is pushed each time', async () => {
  await inFolder(async (dir) => {
    const tool = join(dir, 'bin', 'tool');
    const hub = stand(() => ({ tools: existsSync(tool) ? [readFileSync(tool, 'utf8')] : [] }), [], [tool]);
    expect(hub.pushes.subscribeAgents('app:3')).toEqual({ subscribed: true, agents: { tools: [] } });
    try {
      const step = steps(hub);
      await step('the install is pushed', () => {
        mkdirSync(join(dir, 'bin'));
        writeFileSync(tool, 'v1', { mode: 0o755 });
      }, frame('app:3', { tools: ['v1'] }));
      await step('the replacement is pushed', () => {
        writeFileSync(join(dir, 'bin', 'tool.new'), 'v2', { mode: 0o755 });
        renameSync(join(dir, 'bin', 'tool.new'), tool);
      }, frame('app:3', { tools: ['v2'] }));
      await step('the removal is pushed', () => rmSync(tool), frame('app:3', { tools: [] }));
    } finally {
      hub.pushes.unsubscribe('app:3');
    }
  });
}, TEST_MS);

it('#5569.d2c24464 an unsubscribed app is pushed nothing, and an app subscribing after the last one left is pushed the next write', async () => {
  await inFolder(async (dir) => {
    const file = join(dir, 'servers.json');
    writeFileSync(file, list('probe-one'));
    const hub = stand(servers(file), [file]);
    hub.pushes.subscribeAgents('app:5');
    hub.pushes.subscribeAgents('app:6');
    try {
      const step = steps(hub);
      hub.pushes.unsubscribe('app:5');
      await step('only the app still subscribed is pushed', () => writeFileSync(file, list('probe-one', 'probe-two')), frame('app:6', { servers: ['probe-one', 'probe-two'] }));
      hub.pushes.unsubscribe('app:6');
      expect(hub.pushes.subscribeAgents('app:7')).toEqual({ subscribed: true, agents: { servers: ['probe-one', 'probe-two'] } });
      await step('the app subscribing again is pushed', () => writeFileSync(file, list('probe-one', 'probe-two', 'probe-three')), frame('app:7', { servers: ['probe-one', 'probe-two', 'probe-three'] }));
    } finally {
      for (const sub of ['app:5', 'app:6', 'app:7']) hub.pushes.unsubscribe(sub);
    }
  });
}, TEST_MS);
