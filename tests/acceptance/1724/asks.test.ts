import { afterEach, describe, expect, it } from 'vitest';
import { t26 } from '../806/helpers.ts';
import { AC, CLEAN, TEST_MS, asksAndYou, cleanup, sceneRun, settled } from './helpers.ts';

afterEach(cleanup, 120_000);

describe(`${AC.asks} the run raises no ask and its record holds no event written by you`, () => {
  it(`${AC.asks} the scene run's record, from its session's start, holds no ask and no event written by you`, async () => {
    const { r } = await sceneRun(AC.asks, CLEAN(), 'asks');
    const events = await settled(r.hub, () => true, 0);
    expect(asksAndYou(events, r.since), `${AC.asks} the scene run`).toEqual([]);
  }, TEST_MS);

  it(`${AC.asks} planted: a run that answers itself through an ask fails, naming the ask`, async () => {
    const { r } = await sceneRun(AC.asks, CLEAN(), 'asks-planted');
    const question = 'Which side should the crate face?';
    const asked = t26.pending(t26.callTool(r.stand, 'deep_ask', { kind: 'choice', question, options: [{ id: 'north', label: 'North' }, { id: 'south', label: 'South' }], recommended: 'north' }));
    const created = await t26.filedWhileWaiting(asked, r.hub, (e) => e.kind === 'ask.created' && e.data?.['question'] === question, `deep_ask "${question}"`);
    await r.stand.exec([t26.NODE, t26.CLI, 'inbox', 'answer', `ask:${created.id}`, 'north']);
    await asked;
    const events = await settled(r.hub, (all) => all.some((e) => e.kind === 'ask.answered' && JSON.stringify(e.data).includes(created.id)), 60_000);
    const failures = asksAndYou(events, r.since);
    expect(failures.length, `${AC.asks} the self-answering run fails`).toBeGreaterThan(0);
    expect(failures.join('\n'), `${AC.asks} the failure names the ask`).toContain(`ask:${created.id}`);
  }, TEST_MS);
});
