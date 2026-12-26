import { getHeapSnapshot } from 'node:v8';
import { expect, it } from 'vitest';
import { Beat } from '../src/beat.js';

const timerLists = async (): Promise<number> => {
  const chunks: Buffer[] = [];
  for await (const chunk of getHeapSnapshot()) chunks.push(chunk as Buffer);
  const { snapshot: { meta }, nodes, strings } = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { snapshot: { meta: { node_fields: string[]; node_types: string[][] } }; nodes: number[]; strings: string[] };
  const width = meta.node_fields.length;
  const nameAt = meta.node_fields.indexOf('name');
  const typeAt = meta.node_fields.indexOf('type');
  const object = meta.node_types[typeAt]!.indexOf('object');
  let lists = 0;
  for (let i = 0; i < nodes.length; i += width) if (nodes[i + typeAt] === object && strings[nodes[i + nameAt]!] === 'TimersList') lists++;
  return lists;
};

it('a parked beat woken 500 times holds no more timer lists than before it started', async () => {
  const before = await timerLists();
  let runs = 0;
  let ran = (): void => undefined;
  const beat = new Beat(1, async () => {
    runs++;
    ran();
    return { dueInMs: 600_000 - runs };
  }, 0);
  for (let i = 0; i < 500; i++) {
    const done = new Promise<void>((resolve) => { ran = resolve; });
    beat.wake();
    await done;
    await new Promise((resolve) => setImmediate(resolve));
  }
  beat.stop();
  expect(runs).toBe(500);
  expect(await timerLists() - before).toBeLessThan(10);
}, 120_000);
