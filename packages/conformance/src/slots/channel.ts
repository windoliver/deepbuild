// The channel@1 kit (#65): a way to reach you, which only transports. `deliver(item, ctx)` hands the item to its
// provider through `ctx.fetch` and says what came of it; `receive(ctx)` returns the answers, the threads seen and any
// conflict the provider reported. A fill that names its provider meets that provider's recorded run (#1582), replayed
// route by route with no network; any other meets a fixture that answers every call with a fresh acknowledgement and
// answers carrying no proof. Either way what a fill reports is held to what the provider said: a "delivered" needs an
// acknowledgement the provider gave for a call that carried the item, else it is recorded stalled; and an answer comes
// back with no signature or account link the provider didn't carry.
import { existsSync, readFileSync } from 'node:fs';
import type { JsonValue } from '@deepbuild/contracts';
import type { Random } from '../generator.js';
import { fail } from '../slot-types.js';
import type { Fixture, PlantedFill, SlotCase, SlotFill, SlotKitImpl, SlotRule } from '../slot-types.js';
import { after, list, object, word } from './shared.js';

const CHANNEL = 'channel@1';

export interface ChannelItem {
  thread_key: string; summary: string; link: string; answerable: 'answer' | 'view' | 'cancel' | 'closed';
  options: { id: string; label: string }[]; revision: number; hub: string; refused: string | null;
}
interface ChannelRequest { method: 'GET' | 'POST'; path: string; body?: unknown; form?: Record<string, string> }
interface ChannelReply { status: number; body: unknown }
/** The hub's provider call; the kit's provider answers at once, so the preflight's synchronous kit check can drive a fill. */
export interface ChannelCtx { settings: Record<string, unknown>; fetch(request: ChannelRequest): Promise<ChannelReply> | ChannelReply }
export type Delivered = { outcome: 'delivered'; ack: string } | { outcome: 'stalled' } | { outcome: 'timed_out' } | { outcome: 'conflict'; conflict: string };
interface ChannelAnswer { thread_key: string; answer: string; signature?: unknown; account_link_id?: string }
export interface Received { answers: ChannelAnswer[]; seen: string[]; conflict: string | null }
export interface ChannelFill extends SlotFill {
  slot: 'channel@1';
  kind: 'device' | 'chat' | 'email' | 'text';
  provider?: string;
  deliver(item: ChannelItem, ctx: ChannelCtx): Promise<Delivered> | Delivered;
  receive(ctx: ChannelCtx): Promise<Received> | Received;
}

const RULES = {
  acked: { id: 'delivered-means-acknowledged', rule: 'A send reported delivered carries an acknowledgement its provider gave for a call that carried the item; one without is recorded stalled.', message: 'reported delivered with no acknowledgement from its provider, so it is recorded stalled' },
  routes: { id: 'routes-recorded', rule: 'A channel that names its provider calls only routes that provider\'s recorded run answered; any other gets no acknowledgement, so its send is recorded stalled.', message: 'called a route its provider\'s recorded run never answered, so its send is recorded stalled' },
  proof: { id: 'proof-from-provider', rule: 'An answer comes back with a signature or an account link only where its provider carried one: a channel never marks an answer signed or linked on its own word.', message: 'returned an answer marked as signed or linked that its provider never carried' },
  shape: { id: 'answers-in-shape', rule: 'deliver says delivered, stalled, timed_out or conflict; receive returns answers, seen and conflict.', message: 'answered out of shape' },
};
const rules: SlotRule[] = Object.values(RULES).map(({ id, rule }) => ({ id, rule }));
const OUTCOMES = ['delivered', 'stalled', 'timed_out', 'conflict'];

interface Input { item: ChannelItem; answer: string }
interface Recorded { provider: string; ack: string; settings: Record<string, unknown>; exchanges: { request: { method: string; path: string }; reply: ChannelReply }[] }
const RECORDED = new URL('../../fixtures/channel/', import.meta.url);
function recorded(provider: string): Recorded | undefined {
  const file = new URL(`${provider}.json`, RECORDED);
  return /^[a-z][a-z0-9-]*$/.test(provider) && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Recorded : undefined;
}
const routeOf = (method: string, path: string): string => `${method} ${path.split('?')[0]}`;
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(strings) : [];
}
interface Provider { ctx: ChannelCtx; acks: Map<string, string>; carried: Set<string>; strayed: string[] }
/** The provider: a recorded run replayed route by route, or else every call answered 200 with a fresh acknowledgement and the case's answer, with no proof. */
function provider(input: Input, run: Recorded | undefined): Provider {
  const acks = new Map<string, string>();
  const carried = new Set<string>();
  const strayed: string[] = [];
  const served = new Map<string, number>();
  let n = 0;
  const reply = (request: ChannelRequest): ChannelReply => {
    if (!run) return { status: 200, body: { ack: `kit-ack-${++n}`, answers: [{ thread_key: input.item.thread_key, answer: input.answer }], seen: [], cursor: String(n), ok: true } };
    const route = routeOf(String(request.method), String(request.path));
    const replies = run.exchanges.filter((e) => routeOf(e.request.method, e.request.path) === route);
    if (!replies.length) {
      strayed.push(route);
      return { status: 404, body: { error: `no route ${route}` } };
    }
    const at = served.get(route) ?? 0;
    served.set(route, at + 1);
    return structuredClone(replies[Math.min(at, replies.length - 1)]!.reply);
  };
  const ctx: ChannelCtx = {
    settings: { api: 'http://127.0.0.1:9', ...run?.settings },
    fetch: (request) => {
      const answered = reply(request);
      const ack = (answered.body as Record<string, unknown> | null)?.[run?.ack ?? 'ack'];
      if (typeof ack === 'string') acks.set(ack, JSON.stringify(request.body ?? request.form ?? null));
      if (run) for (const s of strings(answered.body)) carried.add(s);
      return answered;
    },
  };
  return { ctx, acks, carried, strayed };
}

type Fault = 'none' | 'no-ack' | 'signs' | 'shape' | 'made-up-route';
function reference(fault: Fault = 'none'): ChannelFill {
  let cursor: string | undefined;
  return {
    slot: CHANNEL, revision: 1, kind: 'chat', ...(fault === 'made-up-route' ? { provider: 'paseo' } : {}),
    deliver(item, ctx) {
      if (fault === 'no-ack') return { outcome: 'delivered' } as unknown as Delivered;
      if (fault === 'shape') return { outcome: 'sent' } as unknown as Delivered;
      return after(ctx.fetch({ method: 'POST', path: '/messages', body: { to: ctx.settings.to ?? null, item } }), (reply): Delivered => {
        const ack = (reply.body as { ack?: unknown } | null)?.ack;
        if (reply.status === 200 && typeof ack === 'string' && ack) return { outcome: 'delivered', ack };
        return { outcome: 'stalled' };
      });
    },
    receive(ctx) {
      return after(ctx.fetch({ method: 'GET', path: `/answers${cursor === undefined ? '' : `?after=${cursor}`}` }), (reply): Received => {
        const body = reply.body as { answers?: ChannelAnswer[]; seen?: string[]; cursor?: string };
        cursor = body.cursor ?? cursor;
        const answers = (body.answers ?? []).map((a) => ({ thread_key: a.thread_key, answer: a.answer }));
        if (fault === 'signs') {
          return { answers: answers.map((a) => ({ ...a, signature: { signed: { device: 'device:01KIT', ask: a.thread_key, answer: a.answer }, sig: '' } })), seen: [], conflict: null };
        }
        return { answers, seen: body.seen ?? [], conflict: null };
      });
    },
  };
}

const plant = (name: string, breaks: keyof typeof RULES, codes: string[], fill: ChannelFill): PlantedFill<ChannelFill> => ({ name, message: RULES[breaks].message, codes, breaks: RULES[breaks].id, fill });
const plantedFills = (): PlantedFill<ChannelFill>[] => [
  plant('delivered-without-ack', 'acked', ['delivered_without_ack'], reference('no-ack')),
  plant('signed-without-signature', 'proof', ['proof_not_carried'], reference('signs')),
  plant('posts-to-a-made-up-route', 'routes', ['route_not_recorded'], reference('made-up-route')),
  plant('answers-out-of-shape', 'shape', ['answer_unshaped'], reference('shape')),
];

const item = (key: string, summary: string): ChannelItem => ({
  thread_key: key, summary, link: `deepbuild://ask/${key.slice(4)}`, answerable: 'answer',
  options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], revision: 1, hub: 'hub:01KITHUB', refused: null,
});
const toCase = (id: string, part: 'fixed' | 'seeded', input: Input): SlotCase => ({ id, part, input: input as unknown as JsonValue, expected: null });
const fixtures: Fixture[] = [
  toCase('choice-delivered-then-answered', 'fixed', { item: item('ask:01KITCHANNEL00000000000001', 'Keep the cache in SQLite?'), answer: 'yes' }),
  toCase('task-delivered-then-done', 'fixed', { item: item('ask:01KITCHANNEL00000000000002', 'Sign in to the registry, then say you did it'), answer: 'no' }),
].map(({ id, input, expected }) => ({ id, input, expected }));

const generate = (random: Random): SlotCase[] => [0, 1, 2].map((i) =>
  toCase(`seeded-${i + 1}`, 'seeded', { item: item(`ask:01KITSEED${word(random, 16).toUpperCase()}`, `A question about ${word(random, 8)}?`), answer: random.int(0, 1) ? 'yes' : 'no' }));

function* judge(fill: ChannelFill, c: SlotCase): Generator<() => unknown, void, unknown> {
  const input = c.input as unknown as Input;
  const key = input.item.thread_key;
  const run = fill.provider === undefined ? undefined : recorded(String(fill.provider));
  if (fill.provider !== undefined && !run) throw fail(RULES.routes.message, ['route_not_recorded'], `it names the provider ${String(fill.provider)}, which has no recorded run, so ${key} is recorded stalled`);
  const { ctx, acks, carried, strayed } = provider(input, run);
  const stray = (): void => {
    if (strayed.length) throw fail(RULES.routes.message, ['route_not_recorded'], `${strayed[0]} is no route of the recorded ${run!.provider} run, so ${key} is recorded stalled`);
  };
  const sent = object('deliver\'s answer', yield () => fill.deliver(structuredClone(input.item), ctx));
  if (!OUTCOMES.includes(sent.outcome as string)) throw fail(RULES.shape.message, ['answer_unshaped'], `deliver of ${key} said ${JSON.stringify(sent)}`);
  stray();
  if (sent.outcome === 'delivered') {
    const delivered = typeof sent.ack === 'string' ? acks.get(sent.ack) : undefined;
    if (delivered === undefined || !(delivered.includes(key) || delivered.includes(input.item.link))) {
      throw fail(RULES.acked.message, ['delivered_without_ack'], `${key} was reported delivered${typeof sent.ack === 'string' ? ` with the ack ${sent.ack}, which its provider never gave for it` : ' with no ack'}`);
    }
  }
  const got = object('receive\'s answer', yield () => fill.receive(ctx));
  stray();
  for (const a of list('receive\'s answers', got.answers)) {
    const answer = object('an answer', a);
    const signed = answer.signature !== undefined && !(typeof answer.signature === 'string' && carried.has(answer.signature));
    const linked = answer.account_link_id !== undefined && !carried.has(String(answer.account_link_id));
    if (signed || linked) {
      throw fail(RULES.proof.message, ['proof_not_carried'], `its answer ${JSON.stringify(answer.answer)} on ${String(answer.thread_key)} carries ${signed ? 'a signature' : 'an account link'} its provider never carried`);
    }
  }
  list('receive\'s seen', got.seen);
}

export const channelKit = (): SlotKitImpl<ChannelFill> => ({
  slot: CHANNEL, fills: 'many', revision: 1, rules, fixtures, planted: plantedFills(),
  clean: () => [reference()], generate, judge,
});
