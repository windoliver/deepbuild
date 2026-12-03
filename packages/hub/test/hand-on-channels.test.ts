import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Channels, type ChannelAsk } from '../src/channels.js';
import { Devices } from '../src/trusted.js';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-hub-hand-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

const handedByOwnerToBob: ChannelAsk = {
  handle: 'ask:HANDED', kind: 'choice', may_answer: null, question: 'Keep the draft state?', options: [{ id: 'keep', label: 'Keep it' }],
  status: 'shown', outcome: 'unanswered', answer: null, plan: null, revision: 1, routes: ['bob'], handed: [{ by: 'you', to: 'bob' }],
};

it('an ask the owner handed on never goes to the owner\'s own channel, and goes to the person it was handed to', async () => {
  writeFileSync(join(dir, 'channels.json'), JSON.stringify({
    channels: { phone: { api: 'http://127.0.0.1:9' }, 'bob-chat': { api: 'http://127.0.0.1:9', person: 'bob' } },
    routes: [{ kinds: ['choice'], to: ['phone'] }, { kinds: ['choice'], to: ['bob-chat'] }],
  }));
  const sent = new Map<string, string[]>();
  const passes = new Map<string, number>();
  let look = (): void => undefined;
  const nothing = async (): Promise<void> => undefined;
  const channels = new Channels({
    root: dir, hub: 'test-hub', now: Date.now, devices: new Devices(join(dir, 'devices.json')),
    loaded: () => [{ name: 'phone', kind: 'device', steps: true }, { name: 'bob-chat', kind: 'chat', steps: false }],
    call: async (name, op, item) => {
      if (op === 'receive') {
        passes.set(name, (passes.get(name) ?? 0) + 1);
        look();
        return { answers: [], seen: [], conflict: null };
      }
      sent.set(name, [...(sent.get(name) ?? []), item!.thread_key]);
      return { outcome: 'delivered', ack: `${name}:${item!.thread_key}` };
    },
    asks: async () => [handedByOwnerToBob],
    append: nothing, answer: nothing, cancel: nothing,
  });
  channels.start();
  try {
    await new Promise<void>((resolve) => {
      // deadline: passes that never come fail at the expects below, naming what was sent
      const bound = setTimeout(resolve, 10_000);
      look = () => { if (['phone', 'bob-chat'].every((name) => (passes.get(name) ?? 0) >= 3)) { clearTimeout(bound); resolve(); } };
    });
  } finally {
    channels.stop();
  }
  expect(sent.get('phone') ?? []).toEqual([]);
  expect(sent.get('bob-chat')).toEqual(['ask:HANDED']);
});
