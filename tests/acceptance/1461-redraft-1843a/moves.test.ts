import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  blocked, cleanup, feedAnswered, feedAsk, flat, listOf, listRows, makeWorld, replicaOf, TEN, wordsOf,
  type Replica, type Snapshot, type World,
} from '../1461/helpers.ts';

const addressOf = (handle: string): string => `ask/${handle.replace(/^ask:/, '')}`;
const placesOf = (s: Snapshot): Map<string, number[]> => new Map(listRows(s).map((n) => [String(n.id), n.bounds]));
const askRowsOf = (s: Snapshot): string[] => listRows(s).map((n) => String(n.id)).filter((id) => id.startsWith('ask:'));
const sessionRowsOf = (s: Snapshot): string[] => listRows(s).map((n) => String(n.id)).filter((id) => id.startsWith('session:'));
const centreOf = (b: number[]): number[] => [Math.round(b[0]! + b[2]! / 2), Math.round(b[1]! + b[3]! / 2)];
const within = (b: number[], box: number[]): boolean => b[0]! >= box[0]! && b[1]! >= box[1]! && b[0]! + b[2]! <= box[0]! + box[2]! && b[1]! + b[3]! <= box[1]! + box[3]!;
const focusInList = (s: Snapshot): boolean => listRows(s).some((n) => n.id === s.focus);

function rowsThatMoved(before: Map<string, number[]>, after: Map<string, number[]>, skip: string | null, when: string): string[] {
  const out: string[] = [];
  for (const [id, was] of before) {
    if (id === skip) continue;
    const now = after.get(id);
    if (!now) out.push(`row ${id} left the list ${when}`);
    else if (now[0] !== was[0] || now[1] !== was[1]) out.push(`row ${id} moved from (${was[0]}, ${was[1]}) to (${now[0]}, ${now[1]}) ${when}`);
  }
  return out;
}

function answeredRowKept(s: Snapshot, before: Map<string, number[]>, row: string, when: string): string[] {
  const out = rowsThatMoved(before, placesOf(s), null, when);
  const node = listRows(s).find((n) => n.id === row);
  const word = flat(s.tree).find((n) => n.id === `${row}:word`);
  if (node && !(word && /answered/i.test(wordsOf(s, word)))) out.push(`row ${row} is in its slot but its state word doesn't read answered ${when}`);
  return out;
}

async function pointerOffList(r: Replica): Promise<void> {
  const list = listOf((await r.see()).snapshot) ?? blocked('the window has no list node to move the pointer off');
  const [x, y, width, height] = list.bounds as [number, number, number, number];
  await r.must('the pointer moved off the list onto the page', { call: 'act', act: { kind: 'hover', point: [x + width + 40, Math.round(y + height / 2)] } });
}

async function moveFocus(r: Replica, intoList: boolean): Promise<boolean> {
  for (let press = 0; press < 3; press++) {
    if (focusInList((await r.see()).snapshot) === intoList) return true;
    await r.press('f6');
  }
  return focusInList((await r.see()).snapshot) === intoList;
}

function askOfRow(w: World, row: string): World['asks'][number] {
  return w.asks.find((a) => a.handle === row) ?? blocked(`the list's row ${row} is none of the world's asks`);
}

async function answerFirstAsk(w: World, plant?: string): Promise<string[]> {
  const r = await replicaOf(w, {}, plant);
  try {
    const opened = await r.see();
    const asks = askRowsOf(opened.snapshot);
    if (asks.length !== 2) return [`the list holds ${asks.length} ask rows, not the fixture's 2`];
    const [first, second] = asks as [string, string];
    const failures: string[] = [];
    if (opened.address !== addressOf(first)) failures.push(`the app opened on ${opened.address}, not the first ask ${addressOf(first)}`);
    await r.waitValue('question-card', 'armed');
    const armed = (await r.see()).snapshot;
    const before = placesOf(armed);
    const card = flat(armed.tree).find((n) => n.id === 'question-card');
    const label = askOfRow(w, first).options[0]!.label;
    const option = card && flat(armed.tree).find((n) => n.role === 'button' && n.name === label && within(n.bounds, card.bounds));
    if (!option) return [...failures, `the first ask's card holds no button "${label}"`];
    await r.clickAt(centreOf(option.bounds));
    let seen = await r.see();
    for (let frame = 0; frame < 10 && seen.address !== addressOf(second); frame++) {
      await r.wait(100);
      seen = await r.see();
    }
    if (seen.address !== addressOf(second)) failures.push(`after answering the first ask the page is ${seen.address}, not the second ask ${addressOf(second)}`);
    failures.push(...rowsThatMoved(before, placesOf(seen.snapshot), first, 'when the first ask was answered'));
    const { hub } = await r.close();
    if (!(hub ?? []).some((c) => c.method === 'ask.answer' && JSON.stringify(c.params).includes(first.replace(/^ask:/, '')))) failures.push(`the app sent no ask.answer for ${first}`);
    return failures;
  } finally {
    await r.stop();
  }
}

async function answeredFromDeepWhileInList(w: World, plant?: string): Promise<{ row: string; failures: string[] }> {
  const r = await replicaOf(w, {}, plant);
  try {
    const opened = (await r.see()).snapshot;
    const resting = sessionRowsOf(opened)[0] ?? blocked('the list holds no session row to rest the pointer on');
    await r.hover({ id: resting });
    if (!(await moveFocus(r, true))) return { row: '', failures: ['F6 never put focus in the list'] };
    const inList = (await r.see()).snapshot;
    const row = askRowsOf(inList).find((id) => id !== inList.focus) ?? blocked('the list holds no ask row without focus on it');
    const ask = askOfRow(w, row);
    const before = placesOf(inList);
    await feedAnswered(r, { handle: row, session: ask.session, option: ask.options[0]!.id });
    await r.wait(3000);
    const failures = answeredRowKept((await r.see()).snapshot, before, row, `3 s after ${row} was answered from deep, with focus in the list and the pointer resting on ${resting}`);
    await pointerOffList(r);
    if (!(await moveFocus(r, false))) failures.push('F6 never took focus out of the list');
    await r.wait(1800);
    failures.push(...answeredRowKept((await r.see()).snapshot, before, row, '1.8 s after focus and pointer left the list'));
    await r.wait(700);
    if (placesOf((await r.see()).snapshot).has(row)) failures.push(`row ${row} still holds its slot 2.5 s after focus and pointer left the list`);
    return { row, failures };
  } finally {
    await r.stop();
  }
}

describe('when rows move', () => {
  let w: World;
  beforeAll(async () => { w = await makeWorld(TEN); }, 600_000);
  afterAll(async () => { await cleanup(); });

  test('AC4 #1461.c3edd46c: answering the first ask selects the second and moves no other row', async () => {
    expect(await answerFirstAsk(w)).toEqual([]);
  });

  test('AC4 #1461.c3edd46c: a planted list that reorders rows when the first ask is answered fails, naming the row', async () => {
    const failures = await answerFirstAsk(w, 'list-closes-gap');
    expect(failures.filter((f) => /^row (ask|session|quiet):\S+ (moved|left)/.test(f))).not.toEqual([]);
  });

  test('AC13 #1461.88d0792f: a row whose ask is answered elsewhere keeps its slot 1.5 s and has left by 2.5 s', async () => {
    const r = await replicaOf(w);
    try {
      await pointerOffList(r);
      expect(await moveFocus(r, false), 'focus out of the list').toBe(true);
      const before = (await r.see()).snapshot;
      const row = askRowsOf(before)[1] ?? blocked('the list holds no second ask row');
      const ask = askOfRow(w, row);
      await feedAnswered(r, { handle: row, session: ask.session, option: ask.options[0]!.id });
      await r.wait(1500);
      expect(rowsThatMoved(placesOf(before), placesOf((await r.see()).snapshot), null, `1.5 s after ${row} was answered from deep`)).toEqual([]);
      await r.wait(1000);
      expect(placesOf((await r.see()).snapshot).has(row), `row ${row} 2.5 s after it was answered from deep`).toBe(false);
    } finally {
      await r.stop();
    }
  });

  test('AC13 #1461.88d0792f: a new ask\'s row is in the list a frame after it arrives, under the other asks, with the pointer resting in the list', async () => {
    const r = await replicaOf(w);
    try {
      const opened = await r.see();
      const resting = sessionRowsOf(opened.snapshot)[2] ?? blocked('the list holds no third session row');
      await r.hover({ id: resting });
      const before = askRowsOf((await r.see()).snapshot);
      const session = opened.rows.find((row) => row.id.startsWith('session:')) ?? blocked('the replica reports no session row');
      const added = await feedAsk(r, session, 'Publish the guide on Friday or Monday?', 'choice');
      await r.wait(17);
      const after = askRowsOf((await r.see()).snapshot);
      expect(after, `the ask rows a frame after ${added} arrived`).toEqual([...before, added]);
    } finally {
      await r.stop();
    }
  });

  test('AC24 #1461.fc59e373: with focus in the list, an ask answered from deep keeps its row in place, drawn answered, until focus and pointer have been out of the list for 2 s', async () => {
    expect((await answeredFromDeepWhileInList(w)).failures).toEqual([]);
  });

  test('AC24 #1461.fc59e373: a planted list that closes the gap under a resting pointer fails, naming the row', async () => {
    const { row, failures } = await answeredFromDeepWhileInList(w, 'list-closes-gap');
    expect(row).not.toBe('');
    expect(failures.filter((f) => f.startsWith(`row ${row} `) || /^row \S+ moved from /.test(f))).not.toEqual([]);
  });
});
