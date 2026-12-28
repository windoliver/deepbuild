import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord, ulid } from '@deepbuild/record';
import { expect, it } from 'vitest';
import { AnswerDelivery } from '../src/answer-delivery.js';
import type { Draft } from '../src/wire.js';

type AnswerDeliveryOptions = ConstructorParameters<typeof AnswerDelivery>[0];

function delivery(raw: (query: string, values?: readonly string[]) => Promise<unknown[]> = async () => [], live = new Map([['s1', {}]])) {
  const options = {
    settings: { held: [] },
    services: { now: () => Date.UTC(2026, 10, 23, 12), record: { raw } },
    events: { append: async () => undefined, connection: () => ({}) },
    state: () => ({ live, sessions: new Map(), sessionPeople: new Map(), projects: new Map(), acks: new Map(), midTurn: new Map(), turnsStarted: new Map(), onScreen: new Map() }),
    schedule: { queue: async () => undefined, askingSoon: () => undefined },
  };
  return new AnswerDelivery(options as unknown as AnswerDeliveryOptions);
}

it('#3309 a set-aside prompt takes the notes a lost reply gave back and the notes sent since, each once', async () => {
  const d = delivery();
  d.inPromptReply('hook-1', 's1', [], [], false, { notes: [{ session: 's1', text: 'Keep the Lisbon rate.', request: 'r1' }] });
  d.promptReplyGone('hook-1');
  await d.note({ session: 's1', text: 'Round to cents.', request: 'r2' });
  const held: Draft[] = [{ kind: 'user.ask', v: 1, id: '01K74FKZVK8Q2X5R7M3N9P0001', ts: 0, data: { msg: 0, text: 'Then run the tests.', tasks: [], from: 'person' }, fill: 'msg' } as unknown as Draft];
  const notes = d.takeCarried('s1', held);
  expect(notes?.map((n) => n.request), 'the given-back note first, then the one sent since').toEqual(['r1', 'r2']);
  expect(held.filter((x) => x.kind === 'user.ask' && x.data.request === 'r2').length, 'the note sent since is recorded with this prompt').toBe(1);
  expect(d.takeCarried('s1'), 'taken once').toBeUndefined();
});

it('#3309 a note a lost reply gave back outlives the session\'s end and goes with the first prompt of its resume', () => {
  const d = delivery();
  d.inPromptReply('hook-1', 's1', [], [], true, { notes: [{ session: 's1', text: 'Keep the Lisbon rate.', request: 'r1' }] });
  d.track({ id: 'hook-2', event: 'SessionEnd', session: 's1', agent: 'claude-code', cwd: '' } as unknown as Parameters<AnswerDelivery['track']>[0]);
  expect(d.takeCarried('s1')?.map((n) => n.request), 'the resumed session\'s first prompt carries it').toEqual(['r1']);
});

it('words to an agent DeepBuild only watches wait for its next prompt, also for a hub that has just started', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'given-back-'));
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  try {
    const watched = (on: boolean) => record.append({ writer: 'core', actor: 'you', scope: 'you', session: 's1', agent: 'claude-code' }, { v: 1, id: ulid(Date.now()), kind: 'holds.watch', subject: 'session:s1', ts: Date.now(), data: { cause: 'version', on, version: '9.9.9' } });
    const waits = async (request: string) => (await delivery((query, values) => record.raw(query, values), new Map([['s1', { agent: 'claude-code', state: 'working' }]])).note({ session: 's1', text: 'Round to cents.', request })).waits;
    await watched(true);
    expect(await waits('r1')).toBe('next_prompt');
    await watched(false);
    expect(await waits('r2')).toBeUndefined();
  } finally { await record.close(); rmSync(dir, { recursive: true, force: true }); }
});
