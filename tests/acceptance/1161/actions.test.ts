import { describe, expect, it } from 'vitest';
import { answer, hubWorld, inbox, type HubWorld, type Outcome } from './hub.ts';
import {
  act, agentCall, approveAll, carrying, ID, pkg, requestId, SEND_SUMMARY, SET_ALERT, STOCKS, stocksWorld, t, waitUntil,
} from './helpers.ts';
import { judgeReported } from './judges.ts';

const NVDA_200 = JSON.stringify({ symbol: 'NVDA', above: 200 });
const call = (w: HubWorld, action: string, request: string, input: string): Promise<Outcome> =>
  w.agent.callTool('deep-actions', 'call_action', { action, request, input });
const askOf = (o: Outcome): string | undefined => (o.value?.status === 'held' && typeof o.value.ask === 'string' ? o.value.ask : undefined);

async function session(plant?: string): Promise<HubWorld> {
  const w = await hubWorld([pkg('stocks', { schedule: false })], plant);
  await w.agent.initialize('deep');
  await w.agent.initialize('deep-actions');
  return w;
}
async function yes(w: HubWorld, ask: string, label: string): Promise<void> {
  const row = (await inbox(w.home)).find((r) => r.id === ask);
  const option = row?.actions.find((a) => a.label === label);
  expect(option, `deep inbox lists ${ask} with the option ${label}: ${JSON.stringify(row)}`).toBeDefined();
  const r = await answer(w.home, ask, option!.answer);
  expect(r.code, `deep inbox answer ${ask} ${option!.answer}: ${r.stdout}${r.stderr}`).toBe(0);
}
async function setAlertTwice(w: HubWorld): Promise<{ first: string; again: string; asks: string[] }> {
  const first = requestId();
  const held = await call(w, SET_ALERT, first, NVDA_200);
  const ask = askOf(held);
  expect(ask, `set_alert's first call raises an ask: ${JSON.stringify(held.value)}`).toBeDefined();
  const asks = (await w.events()).filter((e) => e.kind === 'ask.created' && JSON.stringify(e.data).includes(SET_ALERT)).map((e) => String(e.subject ?? e.id));
  await yes(w, ask!, 'Change it');
  const done = await call(w, SET_ALERT, first, NVDA_200);
  expect(done.isError, `set_alert runs once you said yes: ${JSON.stringify(done.value)}`).toBe(false);
  const again = requestId();
  let second = await call(w, SET_ALERT, again, NVDA_200);
  const secondAsk = askOf(second);
  if (secondAsk) {
    await yes(w, secondAsk, 'Change it');
    second = await call(w, SET_ALERT, again, NVDA_200);
  }
  expect(second.isError, `set_alert again: ${JSON.stringify(second.value)}`).toBe(false);
  return { first, again, asks };
}

describe(`AC2 ${ID.ac2} The session finds set-alert through deep-actions, the deep server listing only core tools; its call raises one ask, then records one action.entered and one action.reported whose changed names the alert, and again changed: []; send-summary always asks and goes out once when retried; a hub copying the report into changed fails, naming the call`, () => {
  it('AC2 the session finds set_alert through deep-actions while deep lists only core tools; its call raises one ask, answered with deep inbox answer, then one action.entered and one action.reported naming the alert, and again changed: []', async () => {
    const w = await session();
    const core = (await w.agent.tools('deep')).map((x) => x.name);
    expect(core.length, 'the deep server lists tools').toBeGreaterThan(0);
    expect(core.filter((name) => !name.startsWith('deep_')), 'the deep server lists only core tools').toEqual([]);
    expect((await w.agent.tools('deep-actions')).map((x) => x.name), 'deep-actions offers find_actions and call_action').toEqual(expect.arrayContaining(['find_actions', 'call_action']));
    const found = await w.agent.callTool('deep-actions', 'find_actions', { query: 'set an alert' });
    expect(JSON.stringify(found.value), 'find_actions finds set_alert').toContain(SET_ALERT);

    const { first, again, asks } = await setAlertTwice(w);
    expect(asks.length, `set_alert's call raised one ask: ${JSON.stringify(asks)}`).toBe(1);
    const all = await w.events();
    expect(judgeReported(all, first, 'names the alert')).toEqual([]);
    expect(judgeReported(all, again, 'none')).toEqual([]);
  }, 300_000);

  it('AC2 send_summary asks on every call, even after your yes to the one before, and the call you said yes to runs once however often it is retried', async () => {
    const w = await session();
    const first = requestId();
    const input = JSON.stringify({ day: '2026-11-02' });
    const ask = askOf(await call(w, SEND_SUMMARY, first, input));
    expect(ask, 'send_summary\'s call raises an ask').toBeDefined();
    await yes(w, ask!, 'Send it');
    await call(w, SEND_SUMMARY, first, input);
    await call(w, SEND_SUMMARY, first, input);
    const next = await call(w, SEND_SUMMARY, requestId(), JSON.stringify({ day: '2026-11-03' }));
    const nextAsk = askOf(next);
    expect(nextAsk, `the next send_summary asks again: ${JSON.stringify(next.value)}`).toBeDefined();
    expect(nextAsk, 'with an ask of its own').not.toBe(ask);
    const entered = (await w.events()).filter((e) => e.kind === 'action.entered' && e.data?.request === first);
    expect(entered.length, 'the send you said yes to ran once, though retried twice').toBe(1);
  }, 300_000);

  it('AC2 send_summary you said yes to goes out once when retried: the mail provider gets exactly one request', async () => {
    const s = await stocksWorld(t('10:00:00'), { probe: { schedule: false } });
    const session = requestId();
    const request = requestId();
    const sending = act(s.h, STOCKS, SEND_SUMMARY, { day: '2026-11-02' }, agentCall(session), request);
    await waitUntil(async () => (await approveAll(s.w)) > 0, 30_000, 'the ask for the send');
    const done = await sending;
    expect(done.status, `the send ran once you said yes: ${JSON.stringify(done)}`).toBe('done');
    const retried = await act(s.h, STOCKS, SEND_SUMMARY, { day: '2026-11-02' }, agentCall(session), request);
    expect(retried.status, `the retry is answered: ${JSON.stringify(retried)}`).toBe('done');
    expect(carrying(s.mail, 'summary-2026-11-02').length, 'the mail provider got exactly one request').toBe(1);
  }, 180_000);

  it('AC2 (wrong program) a hub copying the report into changed fails, naming the call', async () => {
    const w = await session('copies-report-changed');
    const { again } = await setAlertTwice(w);
    const problems = judgeReported(await w.events(), again, 'none');
    expect(problems.some((p) => /the call \S+ says changed/.test(p)), `the twin fails, naming the call: ${JSON.stringify(problems)}`).toBe(true);
  }, 300_000);
});
