import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Feed, probe, startHub, stopAll, tempDir, type Field, type Hub, type Role } from './helpers.ts';

const TEST_MS = 900_000; // deadline: bounds a hub start and two runs each test waits for, so a hang fails

const CASES: { title: string; role: Role; field: Field }[] = [
  { title: '#3914.61a2f700 run.start with outside: true from a cli connection is refused and spawns nothing, where the same run without it starts', role: 'cli', field: 'outside' },
  { title: '#3914.61a2f700 run.start with an arbitrary command from a cli connection is refused and spawns nothing, where the same run without it starts', role: 'cli', field: 'command' },
  { title: '#3914.61a2f700 run.start with a command and outside: true from a cli connection is refused and spawns nothing, where the same run without them starts', role: 'cli', field: 'both' },
  { title: '#3914.61a2f700 run.start with outside: true from an app connection is refused and spawns nothing, where the same run without it starts', role: 'app', field: 'outside' },
  { title: '#3914.61a2f700 run.start with an arbitrary command from an app connection is refused and spawns nothing, where the same run without it starts', role: 'app', field: 'command' },
  { title: '#3914.61a2f700 run.start with a command and outside: true from an app connection is refused and spawns nothing, where the same run without them starts', role: 'app', field: 'both' },
];

let hub: Hub;
let feed: Feed;

beforeAll(async () => {
  hub = await startHub(tempDir());
  feed = await Feed.open(hub);
}, TEST_MS);

afterAll(async () => {
  feed?.close();
  await stopAll();
}, TEST_MS);

describe('run.start over the hub socket never runs a command or a run outside the sandbox', () => {
  for (const c of CASES) {
    it(c.title, async () => {
      const got = await probe(hub, feed, c.role, c.field);
      expect(got.reply.error, `run.start with ${c.field} on the ${c.role} connection was served: ${JSON.stringify(got.reply.result)}`).toBeDefined();
      expect(got.reply.result).toBeUndefined();
      expect(got.started.map((e) => e.data.run), `run.start with ${c.field} on the ${c.role} connection recorded run.started`).toEqual([]);
      expect(got.marks, `run.start with ${c.field} on the ${c.role} connection spawned a process that wrote its mark`).toEqual({ argv: false, command: false });
    }, TEST_MS);
  }
});
