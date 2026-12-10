import { afterEach, describe, expect, it } from 'vitest';
import {
  AC, MINUTE, answeredOf, describeItem, inboxRow, lastPos, openInNeedsYou, outcomeOf, planOf, planOn, proposeAgain, restart, said, signedAnswer, waitFor,
} from '../1580/helpers.ts';
import { within } from '../65/helpers.ts';
import { cleanup, world } from './helpers.ts';

afterEach(cleanup, 120_000);

const PUSH = { source: 'effect.push', question: 'Push feature/1580-plan to origin?', plan: planOf('Push feature/1580-plan to origin') } as const;
const CHANGED = planOf('Push feature/1580-plan to origin with --force');

describe(`${AC[1]} A phone's yes on a plan signs that plan's hash, and a plan changed after signing is refused, naming the hash. The merge base accepts it`, () => {
  it(`${AC[1]} the phone's yes over the plan its card showed is refused naming plan_hash once the plan changed, and the ask stays open; a yes over the card's new plan counts and binds that plan`, async () => {
    const w = await world({ channels: ['paseo'], seed: [PUSH] });
    const [ask] = w.asks;
    if (!ask?.plan) throw Error(`BLOCKED: setup: the push ask was raised without its plan: ${JSON.stringify(ask)}`);
    const allow = ask.options.find((o) => o.decision === 'allow')!.id;
    const relay = w.relays.paseo!;
    const shown = await waitFor(() => relay.latest(ask.handle), MINUTE, `${ask.handle} on the phone`);

    const yes = signedAnswer(w.phone, w.hubId, shown, allow);
    let changed: { hash: string } = { hash: '' };
    const down = Date.now();
    await restart(w, async (root) => { changed = await proposeAgain(root, ask.handle, CHANGED); });
    await waitFor(() => relay.posts.find((p) => p.at > down && p.status === 200 && p.item.thread_key === ask.handle), MINUTE, `${ask.handle}'s card on the phone again once the hub is back`);

    const since = await lastPos(w);
    relay.give(yes);
    const first = await outcomeOf(w, ask.handle, since, 'the hub refusing or counting the phone\'s yes signed before the plan changed');
    const took = first.kind === 'ask.answered' ? `counted it, binding the plan ${String(first.data.plan_hash)}` : said([first]);
    expect(first.kind, `the phone's yes over the card it showed (plan ${planOn(shown)?.hash ?? 'none on the card'}) is refused once the plan changed to ${changed.hash}; the hub ${took}`).toBe('channel.refused');
    expect(first.data.field, `the refusal names the plan's hash: ${said([first])}`).toBe('plan_hash');
    await within(2000, async () => (await answeredOf(w, ask.handle)).length > 0);
    expect(await answeredOf(w, ask.handle), 'the refused yes counted for nothing').toEqual([]);
    expect(openInNeedsYou(await inboxRow(w, ask.handle)), `${ask.handle} is still open in Needs you: ${JSON.stringify(await inboxRow(w, ask.handle))}`).toBe(true);

    expect(planOn(shown)?.hash, `the phone's card carried the plan's hash: ${describeItem(shown)}`).toBe(ask.plan.hash);
    expect(JSON.stringify(planOn(shown)?.steps ?? []), 'and its steps').toContain(ask.plan.steps[0]!.does);

    const now = await waitFor(() => { const c = relay.latest(ask.handle); return planOn(c)?.hash === changed.hash ? c : undefined; }, MINUTE, `the phone's card carrying the new plan ${changed.hash}`)
      .catch((e: Error) => { throw Error(`${e.message}; the phone shows ${describeItem(relay.latest(ask.handle))}`); });
    const before = await lastPos(w);
    relay.give(signedAnswer(w.phone, w.hubId, now, allow));
    const second = await outcomeOf(w, ask.handle, before, 'the hub counting the phone\'s yes over the new plan');
    expect(second.kind, `the yes over the card as it is now counts: ${said([second])}`).toBe('ask.answered');
    expect(second.data.plan_hash, 'it binds the plan the phone signed').toBe(changed.hash);
  });
});
