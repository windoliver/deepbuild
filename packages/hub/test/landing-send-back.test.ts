import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord } from '@deepbuild/record';
import { expect, it } from 'vitest';
import { AnswerDelivery } from '../src/answer-delivery.js';
import { ulid } from '../src/wire.js';

it('a change that no longer merges goes back to the attempt whose branch it is, and to no other on its issue', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-send-back-')));
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  try {
    for (const [session, branch] of [['S1', 'deep/7'], ['S2', 'deep/7-2']] as const) {
      const run = `run:${ulid(Date.now())}`;
      const append = (kind: string, data: object) => record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 1, id: ulid(Date.now()), kind, ts: Date.now(), subject: run, data: data as never });
      await append('start.started', {
        run, ask: 'ask:01', repo: dir, issue: 7, agent: 'claude-code', version: '1', home: '~', mode: 'default', worktree: join(dir, session), branch, base: '0'.repeat(40),
        sandbox: { sandboxed: true, walls: { writes: true, credentials: true, network: true } },
      });
      await append('start.session', { run, session, agent: 'claude-code' });
    }
    const live = new Map(['S1', 'S2'].map((session) => [session, { cwd: join(dir, session) }]));
    const delivery = new AnswerDelivery({ services: { record }, state: () => ({ live }) } as unknown as ConstructorParameters<typeof AnswerDelivery>[0]);
    await delivery.landingSendBack({ checkout: dir, issue: 7, pr: 5, branch: 'deep/7-2', files: ['a.txt'], text: 'Merge main into deep/7-2' });
    expect([...delivery.routes].map(([session, { later }]) => [session, later])).toEqual([['S2', ['Merge main into deep/7-2']]]);
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
