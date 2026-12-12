import { afterEach, describe, expect, it, vi } from 'vitest';
import { openSidebar, type Item, type Sidebar } from './app.ts';

vi.mock('react', async () => (await import('./app.ts')).reactModule);
vi.mock('react/jsx-runtime', async () => (await import('./app.ts')).jsxRuntime);
vi.mock('react/jsx-dev-runtime', async () => (await import('./app.ts')).jsxRuntime);
vi.mock('@getpaseo/plugin/client', async () => (await import('./app.ts')).paseoClient);
vi.mock('@getpaseo/plugin/client/ui', async () => (await import('./app.ts')).ui);

const CLIENT: string = new URL('../../../packages/paseo/index.client.tsx', import.meta.url).href;
const SENT = 'Sent to DeepBuild';
const STALE_REASON = 'ask:db shows revision 2 now, not 1 (planted 5445 refusal)';
const OWN_REASON = 'ask:db refused by the hub (planted 5445 reason)';

const item = (over: Partial<Item> = {}): Item => ({
  thread_key: 'ask:db', summary: 'Which database should the store use?', link: 'https://deepbuild.test/asks/db', answerable: 'answer',
  options: [{ id: 'pg', label: 'Postgres' }, { id: 'sqlite', label: 'SQLite' }], revision: 1, refused: null, ...over,
});
const revision2 = (over: Partial<Item> = {}): Item => item({
  summary: 'Which database should the store use, now that it is multi-tenant?', revision: 2,
  options: [{ id: 'pg-tenants', label: 'Postgres per tenant' }, { id: 'pg-shared', label: 'Shared Postgres' }], ...over,
});

const LOADING = /\bloading\b/i;
const showsLoading = (view: Sidebar): boolean => {
  const s = view.screen();
  return s.texts.some((t) => LOADING.test(t)) || s.hosts.some((h) => /loading|spinner|activityindicator/i.test(h));
};
const hasText = (view: Sidebar, words: string): boolean => view.screen().texts.some((t) => t.includes(words));
const offered = (view: Sidebar): string[] => view.screen().actions.map((a) => a.label);

let view: Sidebar | undefined;
afterEach(() => { view?.close(); view = undefined; });

describe('#5445.dd80d474 Before the first snapshot the view shows that it is loading; a confirmed empty snapshot shows "Nothing needs you"', () => {
  it('#5445.dd80d474 the sidebar reads loading with nothing to choose before needs_you.items sends, and "Nothing needs you" once an empty snapshot arrives', async () => {
    view = await openSidebar(CLIENT);
    const before = view.shown();
    expect(hasText(view, 'Nothing needs you'), `before the first snapshot the view does not claim nothing needs you: ${before}`).toBe(false);
    expect(showsLoading(view), `before the first snapshot the view shows that it is loading: ${before}`).toBe(true);
    expect(offered(view), 'before the first snapshot nothing is offered to choose').toEqual([]);

    await view.deliver([]);
    const after = view.shown();
    expect(hasText(view, 'Nothing needs you'), `a confirmed empty snapshot shows "Nothing needs you": ${after}`).toBe(true);
    expect(showsLoading(view), `after the empty snapshot the view no longer reads loading: ${after}`).toBe(false);
    expect(offered(view), 'an empty snapshot offers nothing to choose').toEqual([]);
  });
});

describe('#5445.1934b378 Show revision 1, answer it, deliver revision 2 on the same thread, then resolve the first call: neither success nor refusal for revision 1 appears on revision 2', () => {
  const outcomes = [
    { name: 'success', reply: { taken: true }, words: SENT },
    { name: 'refusal', reply: { taken: false, reason: STALE_REASON }, words: STALE_REASON },
  ] as const;

  for (const outcome of outcomes) {
    it(`#5445.1934b378 revision 2 arrives before revision 1's ${outcome.name} resolves: revision 2 shows its own options and no word of that ${outcome.name}`, async () => {
      view = await openSidebar(CLIENT);
      await view.deliver([item()]);
      const call = await view.choose('Postgres');
      expect(call.input, 'the answer names revision 1, the revision shown').toEqual({ thread_key: 'ask:db', option: 'pg', revision: 1 });

      await view.deliver([revision2()]);
      await call.settle(outcome.reply);
      const shown = view.shown();
      expect(hasText(view, outcome.words), `revision 1's ${outcome.name} ("${outcome.words}") does not appear on revision 2: ${shown}`).toBe(false);
      expect(hasText(view, 'multi-tenant'), `revision 2 is shown: ${shown}`).toBe(true);
      expect(offered(view).some((a) => a.includes('Postgres per tenant')) && offered(view).some((a) => a.includes('Shared Postgres')), `revision 2's options are offered: ${shown}`).toBe(true);
    });

    it(`#5445.1934b378 revision 1's ${outcome.name} resolves before revision 2 arrives: revision 2 shows its own options and no word of that ${outcome.name}`, async () => {
      view = await openSidebar(CLIENT);
      await view.deliver([item()]);
      const call = await view.choose('Postgres');
      expect(call.input, 'the answer names revision 1, the revision shown').toEqual({ thread_key: 'ask:db', option: 'pg', revision: 1 });

      await call.settle(outcome.reply);
      await view.deliver([revision2()]);
      const shown = view.shown();
      expect(hasText(view, outcome.words), `revision 1's ${outcome.name} ("${outcome.words}") does not appear on revision 2: ${shown}`).toBe(false);
      expect(hasText(view, 'multi-tenant'), `revision 2 is shown: ${shown}`).toBe(true);
      expect(offered(view).some((a) => a.includes('Postgres per tenant')) && offered(view).some((a) => a.includes('Shared Postgres')), `revision 2's options are offered: ${shown}`).toBe(true);
    });
  }
});

describe('#5445.2f3d0fc6 A reply to the current revision still shows its own result, a different thread keeps its own feedback, and a view-only item offers no choice', () => {
  it('#5445.2f3d0fc6 an answer to revision 2, the revision shown, shows "Sent to DeepBuild" when taken', async () => {
    view = await openSidebar(CLIENT);
    await view.deliver([item()]);
    await view.deliver([revision2()]);
    const call = await view.choose('Shared Postgres');
    expect(call.input, 'the answer names revision 2, the revision shown').toEqual({ thread_key: 'ask:db', option: 'pg-shared', revision: 2 });
    await call.settle({ taken: true });
    expect(hasText(view, SENT), `the taken answer to the current revision shows "${SENT}": ${view.shown()}`).toBe(true);
  });

  it('#5445.2f3d0fc6 an answer to revision 2, the revision shown, shows its own refusal when not taken', async () => {
    view = await openSidebar(CLIENT);
    await view.deliver([item()]);
    await view.deliver([revision2()]);
    const call = await view.choose('Shared Postgres');
    expect(call.input, 'the answer names revision 2, the revision shown').toEqual({ thread_key: 'ask:db', option: 'pg-shared', revision: 2 });
    await call.settle({ taken: false, reason: OWN_REASON });
    expect(hasText(view, OWN_REASON), `the refused answer to the current revision shows its reason: ${view.shown()}`).toBe(true);
  });

  it('#5445.2f3d0fc6 a thread answered and taken keeps "Sent to DeepBuild" when a different thread moves to revision 2, which shows none', async () => {
    view = await openSidebar(CLIENT);
    const other = item({ thread_key: 'ask:cache', summary: 'Should the cache be shared across regions?', options: [{ id: 'yes', label: 'Share it' }, { id: 'no', label: 'Keep it regional' }] });
    await view.deliver([item(), other]);
    const call = await view.choose('SQLite');
    await call.settle({ taken: true });
    expect(hasText(view, SENT), `the taken answer on ask:db shows "${SENT}": ${view.shown()}`).toBe(true);

    await view.deliver([item(), { ...other, revision: 2, summary: 'Should the cache be shared across regions, now with a budget?', options: [{ id: 'yes2', label: 'Share within budget' }] }]);
    const shown = view.shown();
    expect(view.screen().texts.filter((t) => t.includes(SENT)).length, `ask:db keeps its own "${SENT}" and ask:cache's revision 2 shows none: ${shown}`).toBe(1);
    expect(offered(view).some((a) => a.includes('Share within budget')), `ask:cache's revision 2 offers its option: ${shown}`).toBe(true);
  });

  it('#5445.2f3d0fc6 a view-only item offers no choice, though it carries options', async () => {
    view = await openSidebar(CLIENT);
    await view.deliver([item({ thread_key: 'ask:deploy', summary: 'Approve the production deploy', answerable: 'view' })]);
    const shown = view.shown();
    expect(hasText(view, 'Approve the production deploy'), `the view-only item is shown: ${shown}`).toBe(true);
    expect(offered(view), `the view-only item offers nothing to choose: ${shown}`).toEqual([]);
  });
});
