import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord, type Connection, type EventInput } from '@deepbuild/record';
import { afterAll, expect, it } from 'vitest';
import { FIX, FLAG, answer, asksRaised, begin, cleanup, draft, isOpen, itemsNaming, judgedAfter, lastPos, listed, makeWorld, settle, startHub, taskVerdicts } from '../../../tests/acceptance/323/helpers.ts';
import { OpenItems } from '../src/open-items.js';

afterAll(cleanup, 60_000);

const PROMPT = 'make the auth middleware reject expired tokens';

it('a proven claim passes with its follow-ups on the record, and a TODO taken out of the change closes its item', async () => {
  const w = await makeWorld({ drafts: [draft(PROMPT)] });
  const hub = await startHub(w);
  const { s, ref } = await begin(w, hub, w.repos.repo!, PROMPT, 'the session');
  await s.edit(FIX.file, FIX.from, `${FIX.to},\n  // TODO: allow for clock skew`);
  await s.edit(FLAG.file, FLAG.from, FLAG.to);
  const first = await lastPos(hub);
  await s.stop('Expired tokens are rejected now.\n\nNext steps:\n- Log out every device from the account page');
  await judgedAfter(hub, ref, first);
  const judged = await settle(hub, () => false, 3000);
  const [todo] = itemsNaming(judged, ref, ['TODO']);
  const [next] = itemsNaming(judged, ref, ['every device']);
  expect([todo, next].map((item) => item !== undefined), listed(judged.filter((e) => e.kind === 'open_item.opened'))).toEqual([true, true]);
  expect(taskVerdicts(judged, ref, first).at(-1)!.data.outcome, listed(taskVerdicts(judged, ref, first))).toBe('PASS');
  await s.edit(FIX.file, '\n  // TODO: allow for clock skew,', '');
  const second = await lastPos(hub);
  await s.stop('Expired tokens are still rejected, with the note taken out.');
  await judgedAfter(hub, ref, second);
  const after = await settle(hub, () => false, 3000);
  expect([isOpen(after, todo!), isOpen(after, next!)], 'the TODO is gone from the change; the follow-up is still to do').toEqual([false, true]);
}, 600_000);

it('deep_status names what an open task has left to prove', async () => {
  const w = await makeWorld({ drafts: [draft(PROMPT)] });
  const hub = await startHub(w);
  const { s, ref } = await begin(w, hub, w.repos.repo!, PROMPT, 'the session');
  const status = (await s.tool('deep_status', {})).value as { tasks?: unknown };
  expect(status.tasks, JSON.stringify(status)).toEqual([{ task_ref: ref, left: [{ id: 'R1', text: 'An expired token is rejected with 401', check: expect.any(String) }] }]);
}, 600_000);

it('deep inbox answer says a check is confirming the step you took', async () => {
  const spec = 'claims:\n  done:\n    checks: [unit, ready]\nchecks:\n  unit: { type: command, run: "node --test tests/unit.test.js", min_tests: 1 }\n  ready: { type: command, run: "test -f vendor/license-accepted" }\n';
  const w = await makeWorld({ drafts: [draft(PROMPT)], spec });
  const hub = await startHub(w);
  const { s } = await begin(w, hub, w.repos.repo!, PROMPT, 'the session');
  const since = await lastPos(hub);
  const asking = s.tool('deep_ask', { kind: 'unblock', question: 'Accept the license', options: null, recommended: null, steps: ['Accept it on the vendor site'], where: 'the vendor site', why: 'the voice tests need it', check: 'ready', thread: null, subject: null }).catch(() => undefined);
  const events = await settle(hub, (all) => asksRaised(all, since).some((a) => a.data.kind === 'unblock'));
  const task = asksRaised(events, since).find((a) => a.data.kind === 'unblock');
  const said = await answer(w, `ask:${task!.id}`, 'done');
  expect(said.stdout, said.stderr).toMatch(/running ready to confirm it/);
  await asking;
}, 600_000);

it('a review thread still open holds a proven claim, and a next step beside it does not', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-holding-'));
  const record = await openRecord({ path: join(dir, 'record.db'), now: Date.now });
  const thread = { id: 'PRRT_1', isResolved: false, path: 'src/auth.js', line: 2, resolvedBy: null, comments: { nodes: [{ author: { login: 'maya' }, body: 'A token that expires now still passes.' }] } };
  const page = { data: { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [thread] } } } } };
  const items = new OpenItems({
    raw: (sql: string, params: string[]) => record.raw(sql, params), append: (connection: Connection, event: EventInput) => record.append(connection, event), connection: () => ({ writer: 'core', actor: 'you', scope: 'you' }),
    asks: () => ({ raise: async () => 'ask:1' }), pin: async () => null, now: Date.now, taskList: () => undefined,
    github: async () => ({ fetch: async () => ({ status: 200, headers: {}, body: { body: '' } }), graphql: async () => ({ status: 200, headers: {}, body: page }) }),
  } as never);
  try {
    await items.atClaim({ session: 's1', agent: 'claude-code', task: 'task:1', cwd: dir, base: 'HEAD', message: 'Done.\n\nNext steps:\n- Log out every device from the account page', transcript: undefined, pr: 'https://github.com/acme/shop/pull/21', same: true });
    const opened = (await record.read({ after: 0, limit: 100 })).filter((event) => event.kind === 'open_item.opened');
    expect(opened).toHaveLength(2);
    expect(await items.holding('task:1')).toEqual([expect.stringContaining('PRRT_1')]);
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
