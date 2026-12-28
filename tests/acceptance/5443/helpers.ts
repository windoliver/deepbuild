import {
  askAt, blocked, byId, driveBins, flat, inside, listOf, listView, makeWorld, overlap, pageOf, replicaOf, runsIn, slot,
  type Replica, type Run, type Seen, type SessionSpec, type Snapshot, type World, type WorldAsk,
} from '../1808/helpers.ts';
import { asksOpen, PROJECT } from '../5213/helpers.ts';

export { cleanup, MIN, type Seen, type World } from '../1808/helpers.ts';

export const ID = {
  topics: '#5443.559cba1c',
  narrow: '#5443.4587340e',
  contract: '#5443.763dc341',
} as const;

export const PLANT = {
  topics: 'title-shows-8',
  narrow: 'title-under-word',
  contract: 'row-24',
} as const;

export const REFERENCE = { width: 1512, height: 982 } as const;
export const NARROWEST = { width: 848, height: 982 } as const;
export const LIST_NARROWEST = 208;

const ELLIPSIS = '…';

export const FIVE: SessionSpec[] = asksOpen(5).map((a) => ({
  key: a.key,
  project: PROJECT,
  title: a.title,
  asks: [{ kind: 'choice', question: a.question, options: a.options, recommended: a.recommended ?? null, default: a.default }],
}));

let made: Promise<World> | undefined;
export const fiveWorld = (): Promise<World> => (made ??= driveBins().then(() => makeWorld(FIVE)));

export const fiveAsks = (w: World): WorldAsk[] =>
  FIVE.map((spec) => w.asks.find((a) => a.key === spec.key) ?? blocked(`the world raised no ask for ${spec.key}`));

export async function windowAt(w: World, size: { width: number; height: number }, plant?: string): Promise<Seen> {
  const r = await replicaOf(w, size, plant);
  try {
    await r.wait(500);
    return await r.see();
  } finally {
    await r.stop();
  }
}

const norm = (text: string): string => text.toLowerCase().replace(/\s+/g, ' ').trim();
const named = (a: WorldAsk): string => `${a.handle} ("${a.question}")`;

export function titleRunsOf(s: Snapshot, row: string): Run[] {
  const title = slot(s, row, 'title');
  return title ? (s.runs ?? []).filter((x) => overlap(x.bounds, title.bounds)).sort((a, b) => a.bounds[0]! - b.bounds[0]!) : [];
}

export const drawnTopic = (s: Snapshot, row: string): string => titleRunsOf(s, row).map((x) => x.text).join('');

export function questionsDrawnTopicLeadsTo(drawn: string, questions: readonly string[]): string[] {
  const pieces = drawn.split(ELLIPSIS).map(norm).filter(Boolean);
  if (!pieces.length) return [];
  return questions.filter((q) => pieces.every((p) => norm(q).includes(p)));
}

export function topicFailures(s: Snapshot, asks: readonly WorldAsk[]): string[] {
  const out: string[] = [];
  const view = listView(s);
  if (!view) return ['the window shows no list (no node with id "list")'];
  const questions = asks.map((a) => a.question);
  const drawn = new Map<string, string>();
  for (const a of asks) {
    const row = byId(s, a.handle);
    if (!row) { out.push(`the list draws no row for ${named(a)}`); continue; }
    if (!inside(row.bounds, view)) out.push(`the row ${named(a)} isn't shown inside the list: at ${JSON.stringify(row.bounds)}, the list at ${JSON.stringify(view)}`);
    if (!String(row.name ?? '').includes(a.question)) out.push(`the row ${named(a)}'s accessible name doesn't hold its full question: it is ${JSON.stringify(row.name)}`);
    const text = drawnTopic(s, a.handle);
    if (!text) { out.push(`the row ${named(a)} draws nothing in its title slot (${a.handle}:title)`); continue; }
    if (titleRunsOf(s, a.handle).some((x) => x.cut)) out.push(`the row ${named(a)} draws its topic clipped at its slot's edge, not cut at a whole character: ${JSON.stringify(text)}`);
    drawn.set(a.handle, text);
    const leads = questionsDrawnTopicLeadsTo(text, questions);
    if (leads.length !== 1 || leads[0] !== a.question) {
      out.push(`the row ${named(a)} draws "${text}", which leads to ${leads.length ? leads.map((q) => `"${q}"`).join(', ') : 'none of the five questions'}, not to its own question alone`);
    }
  }
  for (const [i, a] of asks.entries()) for (const b of asks.slice(i + 1)) {
    const x = drawn.get(a.handle);
    const y = drawn.get(b.handle);
    if (x !== undefined && y !== undefined && norm(x) === norm(y)) out.push(`the rows ${named(a)} and ${named(b)} both draw "${x}"`);
  }
  return out;
}

export function cardFailures(seen: Seen, a: WorldAsk, how: string): string[] {
  if (seen.address !== askAt(a.handle)) return [`${how} on the row ${named(a)} opens ${String(seen.address)}, not its card ${askAt(a.handle)}`];
  const page = pageOf(seen.snapshot);
  if (!page) return [`${how} on the row ${named(a)} opens ${askAt(a.handle)} but the window shows no page`];
  const said = [
    ...flat(page).flatMap((n) => [n.name ?? '', typeof n.value === 'string' ? n.value : '']),
    ...runsIn(seen.snapshot, page.bounds).map((x) => x.text),
  ];
  return said.some((t) => t.includes(a.question)) ? [] : [`${how} on the row ${named(a)} opens ${askAt(a.handle)}, whose page never says its full question "${a.question}"`];
}

export async function clickedCard(r: Replica, a: WorldAsk): Promise<Seen> {
  await r.click({ id: a.handle }, `a click on the row ${named(a)}`);
  await r.wait(500);
  return r.see();
}

export async function keyedCard(r: Replica, a: WorldAsk): Promise<Seen | string> {
  await r.press('escape');
  await r.wait(300);
  let seen = await r.see();
  for (const key of ['down', 'up'] as const) {
    for (let i = 0; i < 30 && seen.snapshot.focus !== a.handle; i++) {
      await r.press(key);
      await r.wait(100);
      seen = await r.see();
    }
    if (seen.snapshot.focus === a.handle) break;
  }
  if (seen.snapshot.focus !== a.handle) return `the arrows never put the keyboard on the row ${named(a)}: it stays on ${JSON.stringify(seen.snapshot.focus)}`;
  await r.press('enter');
  await r.wait(500);
  return r.see();
}

export function narrowRowFailures(s: Snapshot, asks: readonly WorldAsk[]): string[] {
  const out: string[] = [];
  const list = listOf(s);
  if (!list) return ['the window shows no list (no node with id "list")'];
  const width = list.bounds[2]! / s.window.scale;
  if (Math.abs(width - LIST_NARROWEST) > 2) return [`the list is ${width} wide at ${s.window.size.join('×')}, not its narrowest, ${LIST_NARROWEST}`];
  const view = listView(s)!;
  for (const a of asks) {
    const row = byId(s, a.handle);
    if (!row) { out.push(`the list draws no row for ${named(a)}`); continue; }
    const title = titleRunsOf(s, a.handle);
    const word = slot(s, a.handle, 'word');
    const time = slot(s, a.handle, 'time');
    const words = word ? runsIn(s, word.bounds) : [];
    const times = time ? runsIn(s, time.bounds) : [];
    if (!title.length) out.push(`the row ${named(a)} draws no topic in its title slot`);
    if (!word || !words.length) out.push(`the row ${named(a)} draws no kind in its word slot (${a.handle}:word)`);
    else if (word.name && !words.some((x) => x.text === word.name)) out.push(`the row ${named(a)}'s kind "${word.name}" isn't drawn clear in its word slot: it reads ${JSON.stringify(words.map((x) => x.text))}`);
    if (!time || !times.length) out.push(`the row ${named(a)} draws no due time in its time slot (${a.handle}:time)`);
    const parts: [string, Run[]][] = [['topic', title], ['kind', words], ['due time', times]];
    for (const [i, [p, ps]] of parts.entries()) for (const [q, qs] of parts.slice(i + 1)) {
      const hit = ps.find((x) => qs.some((y) => overlap(x.bounds, y.bounds)));
      if (hit) out.push(`the row ${named(a)} draws its ${p} "${hit.text}" over its ${q} ${JSON.stringify(qs.map((y) => y.text))}`);
    }
    for (const x of [...title, ...words, ...times]) if (!inside(x.bounds, view, 2) || !inside(x.bounds, row.bounds, 2)) out.push(`the row ${named(a)} draws "${x.text}" outside its row or the list: at ${JSON.stringify(x.bounds)}`);
  }
  return [...out, ...topicFailures(s, asks)];
}

export function contractFailures(s: Snapshot, asks: readonly WorldAsk[]): string[] {
  const list = listOf(s);
  if (!list) return ['the window shows no list (no node with id "list")'];
  const scale = s.window.scale;
  const pt = (px: number): number => Math.round((px / scale) * 10) / 10;
  const off = (got: number, want: number): boolean => Math.abs(got - want) > scale;
  const left = list.bounds[0]!;
  const right = left + list.bounds[2]!;
  const out: string[] = [];
  for (const a of asks) {
    const id = a.handle;
    const row = byId(s, id);
    if (!row) { out.push(`the list draws no row for ${named(a)}`); continue; }
    const mark = slot(s, id, 'mark');
    const title = slot(s, id, 'title');
    const word = slot(s, id, 'word');
    const time = slot(s, id, 'time');
    const missing = Object.entries({ mark, title, word, time }).filter(([, n]) => !n).map(([p]) => `${id}:${p}`);
    if (missing.length) { out.push(`row ${id} has no slot ${missing.join(', ')}`); continue; }
    const whole = String(title!.name ?? '');
    if (!whole) out.push(`row ${id}'s title slot (${id}:title) names no title`);
    if (!String(row.name ?? '').includes(a.question)) out.push(`row ${id}'s accessible name doesn't hold its full question "${a.question}": it is ${JSON.stringify(row.name)}`);
    const [, top, , height] = row.bounds as [number, number, number, number];
    if (off(height, 32 * scale)) out.push(`row ${id} is ${pt(height)} tall, not 32`);
    for (const [p, n] of [['mark', mark!], ['title', title!], ['state word', word!], ['time', time!]] as const) {
      if (n.bounds[1]! < top - scale || n.bounds[1]! + n.bounds[3]! > top + height + scale) out.push(`row ${id}'s ${p} slot reaches outside the row's height`);
    }
    if (off(mark!.bounds[0]!, left + 16 * scale)) out.push(`row ${id}'s mark slot starts ${pt(mark!.bounds[0]! - left)} from the list's edge, not 16`);
    if (off(mark!.bounds[2]!, 16 * scale)) out.push(`row ${id}'s mark slot is ${pt(mark!.bounds[2]!)} wide, not 16`);
    if (off(title!.bounds[0]!, mark!.bounds[0]! + mark!.bounds[2]! + 8 * scale)) out.push(`row ${id}'s title starts ${pt(title!.bounds[0]! - mark!.bounds[0]! - mark!.bounds[2]!)} after its mark slot, not 8`);
    if (title!.bounds[0]! + title!.bounds[2]! > word!.bounds[0]! + scale) out.push(`row ${id}'s title slot runs past the start of its state word`);
    if (word!.bounds[0]! + word!.bounds[2]! > time!.bounds[0]! + scale) out.push(`row ${id}'s state word doesn't come before its time`);
    if (time!.bounds[2]! < 32 * scale - scale) out.push(`row ${id}'s time slot is ${pt(time!.bounds[2]!)} wide, under 32`);
    if (off(time!.bounds[0]! + time!.bounds[2]!, right - 16 * scale)) out.push(`row ${id}'s time ends ${pt(right - time!.bounds[0]! - time!.bounds[2]!)} from the list's right edge, not 16`);
    if (!runsIn(s, time!.bounds).length) out.push(`row ${id} draws no time: an ask row's time stays`);
    if (whole && !String(row.name ?? '').includes(whole)) out.push(`row ${id}'s accessible name doesn't hold its whole title "${whole}": it is ${JSON.stringify(row.name)}`);
    const runs = titleRunsOf(s, id);
    if (!runs.length) { out.push(`row ${id} draws nothing in its title slot`); continue; }
    if (runs.some((x) => Math.abs(x.bounds[1]! - runs[0]!.bounds[1]!) > runs[0]!.bounds[3]! / 2)) out.push(`row ${id} draws its title on more than one line`);
    const across = (p: number[], q: number[]): number => Math.min(p[0]! + p[2]!, q[0]! + q[2]!) - Math.max(p[0]!, q[0]!);
    for (const [p, n] of [['state word', word!], ['time', time!]] as const) {
      const words = runsIn(s, n.bounds);
      const under = runs.find((x) => words.some((y) => overlap(x.bounds, y.bounds) && across(x.bounds, y.bounds) > x.bounds[3]!));
      if (under) out.push(`row ${id} draws its title under its ${p} slot: "${under.text.slice(0, 30)}" over ${JSON.stringify(words.map((y) => y.text))}`);
    }
    if (word!.name && !runsIn(s, word!.bounds).some((x) => x.text === word!.name)) out.push(`row ${id}'s state word "${word!.name}" isn't drawn clear in its slot`);
    for (const x of runs) if (!inside(x.bounds, title!.bounds, 2)) out.push(`row ${id} draws "${x.text.slice(0, 30)}" past its title slot`);
    const drawn = runs.map((x) => x.text).join('');
    if (runs.some((x) => x.cut)) out.push(`row ${id} is clipped at the edge of its title slot, not cut at a whole character with an ellipsis: ${JSON.stringify(drawn.slice(0, 40))}`);
    else if (whole && drawn !== whole) {
      const kept = drawn.endsWith(ELLIPSIS) ? drawn.slice(0, -ELLIPSIS.length) : null;
      if (kept === null) out.push(`row ${id} is cut without an ellipsis: it draws ${JSON.stringify(drawn)}`);
      else if (!kept.length || !whole.startsWith(kept)) out.push(`row ${id} draws ${JSON.stringify(drawn)}, not its title "${whole}" whole or its start cut at an ellipsis`);
    }
  }
  return out;
}
