import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { ChannelAsk } from '../src/channels.js';
import { phoneAndBob } from './channels-host.js';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-hub-hand-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

const handedByOwnerToBob: ChannelAsk = {
  handle: 'ask:HANDED', kind: 'choice', may_answer: null, question: 'Keep the draft state?', options: [{ id: 'keep', label: 'Keep it' }],
  status: 'shown', outcome: 'unanswered', answer: null, plan: null, revision: 1, routes: ['bob'], handed: [{ by: 'you', to: 'bob' }],
};

it('an ask the owner handed on never goes to the owner\'s own channel, and goes to the person it was handed to', async () => {
  const { channels, sent, passes, until } = phoneAndBob(dir, [handedByOwnerToBob]);
  channels.start();
  try {
    await until(() => ['phone', 'bob-chat'].every((name) => (passes.get(name) ?? 0) >= 3));
  } finally {
    channels.stop();
  }
  expect(sent.get('phone') ?? []).toEqual([]);
  expect(sent.get('bob-chat')).toEqual(['ask:HANDED']);
});
