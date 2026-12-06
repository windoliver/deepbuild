import { afterAll, describe, expect, it } from 'vitest';
import {
  cleanup, feedAnswered, feedAsk, headings, listRows, makeWorld, replicaOf,
  type Replica, type SessionSpec, type Snapshot, type World, type WorldAsk,
} from '../1461/helpers.ts';

const FIRST = 'Keep the cart on SQLite or plain files?';
const SECOND = 'Store the guide index on SQLite or plain files?';
const NEW_ASK = 'Cache search results on SQLite or plain files?';

const TWO_ASKS: SessionSpec[] = [
  { key: 'cart', project: 'shop', title: 'Cart totals', state: 'finished', asks: [{ kind: 'choice', question: FIRST }] },
  { key: 'guide', project: 'docs', title: 'API guide', state: 'finished', asks: [{ kind: 'choice', question: SECOND }] },
  { key: 'billing', project: 'shop', title: 'Billing page' },
  { key: 'refresh', project: 'docs', title: 'Docs refresh' },
  { key: 'index', project: 'search', title: 'Search index' },
  { key: 'ranking', project: 'search', title: 'Ranking tweaks' },
];

afterAll(cleanup, 60_000); // deadline: stopping the hubs and replicas this file started

const addressOf = (handle: string): string => handle.replace(/^ask:/, 'ask/');
const askNamed = (w: World, question: string): WorldAsk => {
  const ask = w.asks.find((a) => a.question === question);
  if (!ask) throw Error(`the world has no ask "${question}"`);
  return ask;
};

function listPlaces(s: Snapshot): Map<string, number[]> {
  const places = new Map<string, number[]>();
  for (const n of [...headings(s), ...listRows(s)]) places.set(String(n.id), n.bounds);
  return places;
}

function listOrder(s: Snapshot): string[] {
  return [...listPlaces(s).entries()].sort((a, b) => a[1][1]! - b[1][1]!).map(([id]) => id);
}

function rowsMoved(before: Snapshot, after: Snapshot, except: string[], when: string): string[] {
  const was = listPlaces(before);
  const now = listPlaces(after);
  const out: string[] = [];
  if (was.size === 0) out.push(`${when}, the list drew no rows to compare (no node with id "list", or no row ids in it)`);
  for (const [id, bounds] of was) {
    if (except.includes(id)) continue;
    const at = now.get(id);
    if (!at) out.push(`${when}, row ${id} left the list`);
    else if (at.some((v, i) => Math.abs(v - bounds[i]!) > 0.5)) out.push(`${when}, row ${id} moved from [${bounds.join(', ')}] to [${at.join(', ')}]`);
  }
  return out;
}

function drawnAnswered(s: Snapshot, row: string, when: string): string[] {
  const node = listRows(s).find((n) => n.id === row);
  if (!node) return [`${when}, row ${row} is not in the list`];
  const said = `${typeof node.value === 'string' ? node.value : ''} ${node.name ?? ''}`;
  const slotWords = (s.runs ?? []).filter((r) => {
    const b = node.bounds;
    return r.bounds[1]! >= b[1]! - 1 && r.bounds[1]! + r.bounds[3]! <= b[1]! + b[3]! + 1;
  }).map((r) => r.text).join(' ');
  return /answered/i.test(`${said} ${slotWords}`) ? [] : [`${when}, row ${row} is not drawn answered: its value, name and words read "${`${said} ${slotWords}`.trim().slice(0, 160)}"`];
}

async function waitForAddress(r: Replica, address: string, ms: number): Promise<string | null> {
  let seen: string | null = null;
  for (let spent = 0; spent <= ms; spent += 250) {
    seen = (await r.see()).address;
    if (seen === address) return seen;
    await r.wait(250);
  }
  return seen;
}

async function answeringFirst(plant?: string): Promise<string[]> {
  const w = await makeWorld(TWO_ASKS);
  const first = askNamed(w, FIRST);
  const second = askNamed(w, SECOND);
  const r = await replicaOf(w, {}, plant);
  try {
    const out: string[] = [];
    const opened = (await r.see()).address;
    if (opened !== addressOf(first.handle)) out.push(`the app opened on ${String(opened)}, not the first ask ${addressOf(first.handle)}`);
    const option = `card-option:${first.options[0]!.id}`;
    await r.waitValue(option, 'armed', 15_000);
    const before = (await r.see()).snapshot;
    await r.click({ id: option }, `pressing ${first.options[0]!.label} on the first ask's card`);
    await r.wait(1000);
    const after = (await r.see()).snapshot;
    out.push(...rowsMoved(before, after, [first.handle], 'a second after the first ask was answered'));
    const selected = await waitForAddress(r, addressOf(second.handle), 12_000);
    if (selected !== addressOf(second.handle)) out.push(`after answering the first ask the app shows ${String(selected)}, not the second ask ${addressOf(second.handle)}`);
    const settled = (await r.see()).snapshot;
    const order = (s: Snapshot): string[] => listOrder(s).filter((id) => id !== first.handle);
    if (order(before).join('\n') !== order(settled).join('\n')) out.push(`once the second ask was selected the list's rows are in a different order: before ${order(before).join(', ')}; now ${order(settled).join(', ')}`);
    return out;
  } finally {
    await r.stop();
  }
}

async function answeredElsewhereThenNewAsk(plant?: string): Promise<string[]> {
  const w = await makeWorld(TWO_ASKS);
  const second = askNamed(w, SECOND);
  const r = await replicaOf(w, {}, plant);
  try {
    const out: string[] = [];
    await r.hover({ id: 'page-title' });
    await r.wait(500);
    const before = (await r.see()).snapshot;
    if (!listPlaces(before).has(second.handle)) out.push(`before the answer, the list holds no row ${second.handle}`);
    await feedAnswered(r, { handle: second.handle, session: second.session, option: second.options[1]!.id });
    await r.wait(1500);
    const held = (await r.see()).snapshot;
    out.push(...rowsMoved(before, held, [], '1.5 s after the ask was answered elsewhere'));
    await r.wait(1000);
    const gone = await r.see();
    if (listPlaces(gone.snapshot).has(second.handle)) out.push(`2.5 s after the ask was answered elsewhere, row ${second.handle} still holds its slot`);
    const billing = gone.rows.find((row) => row.title === 'Billing page');
    if (!billing) return [...out, 'the replica gives no row for the session "Billing page"'];
    const quiet = gone.snapshot;
    const handle = await feedAsk(r, billing, NEW_ASK, 'choice');
    await r.wait(50);
    const arrived = (await r.see()).snapshot;
    const places = listPlaces(arrived);
    const order = listOrder(arrived);
    if (!places.has(handle)) out.push(`50 ms after a new ask arrived, the list has no row ${handle}`);
    else {
      const firstProject = order.find((id) => id.startsWith('heading:') && id !== 'heading:needs-you');
      if (firstProject && order.indexOf(handle) > order.indexOf(firstProject)) out.push(`the new ask's row ${handle} sits below ${firstProject}, not in Needs you`);
      const was = listPlaces(quiet);
      const below = [...was.entries()].filter(([id, b]) => id !== handle && b[1]! >= (places.get(handle)![1]! - 0.5));
      for (const [id, b] of below) {
        const at = places.get(id);
        if (at && at[1]! <= b[1]! + 0.5) out.push(`50 ms after a new ask arrived, row ${id} below it hasn't moved to make room`);
      }
    }
    return out;
  } finally {
    await r.stop();
  }
}

async function answeredFromDeepWithFocusInList(): Promise<string[]> {
  const w = await makeWorld(TWO_ASKS);
  const second = askNamed(w, SECOND);
  const r = await replicaOf(w);
  try {
    const out: string[] = [];
    await r.hover({ id: 'page-title' });
    await r.press('escape');
    await r.wait(500);
    const before = (await r.see()).snapshot;
    await feedAnswered(r, { handle: second.handle, session: second.session, option: second.options[1]!.id });
    await r.wait(4000);
    const focused = (await r.see()).snapshot;
    out.push(...rowsMoved(before, focused, [], '4 s after the ask was answered from deep, focus in the list'));
    out.push(...drawnAnswered(focused, second.handle, '4 s after the ask was answered from deep, focus in the list'));
    await r.press('f6');
    await r.wait(1500);
    const leaving = (await r.see()).snapshot;
    out.push(...rowsMoved(before, leaving, [], '1.5 s after focus and pointer left the list'));
    await r.wait(1000);
    if (listPlaces((await r.see()).snapshot).has(second.handle)) out.push(`2.5 s after focus and pointer left the list, row ${second.handle} still holds its slot`);
    return out;
  } finally {
    await r.stop();
  }
}

async function answeredFromDeepUnderRestingPointer(plant?: string): Promise<string[]> {
  const w = await makeWorld(TWO_ASKS);
  const second = askNamed(w, SECOND);
  const r = await replicaOf(w, {}, plant);
  try {
    const out: string[] = [];
    const start = (await r.see()).snapshot;
    const rows = listRows(start);
    const resting = rows[rows.length - 1];
    if (!resting) return ['the list drew no rows for the pointer to rest on'];
    await r.hover({ id: resting.id });
    await r.wait(500);
    const before = (await r.see()).snapshot;
    await feedAnswered(r, { handle: second.handle, session: second.session, option: second.options[1]!.id });
    await r.wait(3000);
    const after = (await r.see()).snapshot;
    out.push(...rowsMoved(before, after, [], `3 s after the ask was answered from deep, the pointer resting on ${String(resting.id)}`));
    out.push(...drawnAnswered(after, second.handle, `3 s after the ask was answered from deep, the pointer resting on ${String(resting.id)}`));
    return out;
  } finally {
    await r.stop();
  }
}

describe('when rows move: answering, answers from elsewhere and new asks', () => {
  it('AC4 #1461.c3edd46c: answering the first ask selects the second and moves no other row', async () => {
    expect(await answeringFirst()).toEqual([]);
  }, 900_000); // deadline: a world with a hub, the replica's build and launch, and 13 s of virtual time

  it('AC4 #1461.c3edd46c: a planted list that closes the gap under the pointer fails, naming the row', async () => {
    const failures = await answeringFirst('list-closes-gap');
    const w = failures.join('\n');
    expect(w).toMatch(/row (ask:|session:|quiet:|heading:)\S+ moved/);
  }, 900_000); // deadline: a world with a hub, the planted replica's build and launch, and 13 s of virtual time

  it('AC13 #1461.88d0792f: a row whose ask is answered elsewhere waits 2 s before it moves, and a new ask\'s row moves at once', async () => {
    expect(await answeredElsewhereThenNewAsk()).toEqual([]);
  }, 900_000); // deadline: a world with a hub, the replica's build and launch, and 3 s of virtual time

  it('AC13 #1461.88d0792f: a planted list that closes the gap at once fails, naming the answered row', async () => {
    const failures = (await answeredElsewhereThenNewAsk('list-closes-gap')).join('\n');
    expect(failures).toMatch(/1\.5 s after the ask was answered elsewhere, row ask:\S+ left the list/);
  }, 900_000); // deadline: a world with a hub, the planted replica's build and launch, and 3 s of virtual time

  it('AC24 #1461.fc59e373: with focus in the list, an ask answered from deep keeps its row in place, drawn answered, until focus and pointer have been out of the list for 2 s', async () => {
    expect(await answeredFromDeepWithFocusInList()).toEqual([]);
  }, 900_000); // deadline: a world with a hub, the replica's build and launch, and 7 s of virtual time

  it('AC24 #1461.fc59e373: under a resting pointer an answered row keeps its slot, and a planted list that closes the gap fails, naming the row', async () => {
    expect(await answeredFromDeepUnderRestingPointer()).toEqual([]);
    const planted = (await answeredFromDeepUnderRestingPointer('list-closes-gap')).join('\n');
    expect(planted).toMatch(/row (ask:|session:|quiet:|heading:)\S+ (moved|left the list)/);
  }, 1_200_000); // deadline: two worlds with hubs, both replicas' builds and launches, and 7 s of virtual time
});
