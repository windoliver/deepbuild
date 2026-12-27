import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openRecord, ulid, type Connection } from '@deepbuild/record';
import { search } from '../src/search.js';

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

const YOU: Connection = { writer: 'core', actor: 'you', scope: 'you' };

async function decisions() {
  const root = mkdtempSync(join(tmpdir(), 'deep-decisions-'));
  roots.push(root);
  let t = 1_760_000_000_000;
  const now = () => (t += 1000);
  const record = await openRecord({ path: join(root, 'ledger.db'), now });
  const decide = async (question: string): Promise<string> => {
    const [ask, decision] = [ulid(now()), ulid(now())];
    await record.append(YOU, { v: 6, id: ask, kind: 'ask.created', ts: t, data: {
      kind: 'choice', may_answer: 'verified_channel', question, recommended: 'b', default: 'b', deadline: t + 86_400_000, fallback: 'recommended', provisional: false, owner: 'you', key: 'a'.repeat(64),
      options: [{ id: 'a', label: 'Round each line', decision: 'none' }, { id: 'b', label: 'Round the total once', decision: 'none' }], pinned_to: { kind: 'commit', ref: '0'.repeat(40) },
    } });
    await record.append(YOU, { v: 1, id: decision, kind: 'decision.created', ts: now(), data: { key: 'b'.repeat(64), scope: 'all', answer: 'b', ask: `ask:${ask}` } });
    return decision;
  };
  const find = (query: string) => search({ query, index: undefined, raw: (q, p) => record.raw(q, p), worktree: undefined, session: 'caller', covers: () => true, readings: async () => [] });
  return { record, now, decide, find };
}

it('a saved decision is found with the words of the option chosen, however long its question', async () => {
  const { record, decide, find } = await decisions();
  await decide(`How should the invoice be rounded? ${'Each line has its own tax rate. '.repeat(20)}`);
  const { hits } = await find('invoice rounded');
  expect(hits.map((hit) => hit.quote)).toEqual([expect.stringMatching(/^How should the invoice be rounded\?.* → Round the total once \(all\)$/)]);
  expect(hits[0]!.quote.length).toBeLessThanOrEqual(400);
  await record.close();
});

it('a decision the person overruled is no longer found', async () => {
  const { record, now, decide, find } = await decisions();
  const decision = await decide('How should the invoice be rounded?');
  const at = now();
  await record.append(YOU, { v: 1, id: ulid(at), kind: 'decision.overruled', subject: `decision:${decision}`, ts: at, data: { decision: `decision:${decision}` } });
  expect((await find('invoice rounded')).hits).toEqual([]);
  await record.close();
});
