import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, test } from 'vitest';
import { byId, cleanup, flat, MIN, Replica, REPO, type Snapshot } from '../1461/helpers.ts';

const CRITERION = '#2027.1b44116e';
const FIXTURE = join(fileURLToPath(new URL('./', import.meta.url)), 'fixtures/ten-asks.events.jsonl');
const REFERENCE = [1512, 982] as const;
const CARD = 'question-card';
const ARMS_WITHIN_MS = 3000;
const ANSWERED_WITHIN_MS = 5000;

interface FixtureAsk { handle: string; first: string; second: string }
interface Stored { kind: string; subject?: string; data?: { answer?: unknown } }

afterAll(() => cleanup(), MIN);

const said = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 400);
const askAddress = (handle: string): string => `ask/${handle.slice('ask:'.length)}`;

function fixtureAsks(): FixtureAsk[] {
  return readFileSync(FIXTURE, 'utf8').split('\n').filter(Boolean)
    .map((line) => (JSON.parse(line) as { event: { id: string; kind: string; data: { options?: { id: string }[] } } }).event)
    .filter((e) => e.kind === 'ask.created')
    .map((e) => ({ handle: `ask:${e.id}`, first: e.data.options![0]!.id, second: e.data.options![1]!.id }));
}

function nextAskKey(): string {
  const table = JSON.parse(readFileSync(join(REPO, 'crates/deep-app/src/actions.json'), 'utf8')) as { actions: { name: string; key: string | null }[] };
  const key = table.actions.find((a) => a.name === 'Next ask')?.key;
  if (!key) throw Error('BLOCKED: crates/deep-app/src/actions.json gives Next ask no key');
  return key;
}

function holdStillNote(): string {
  return (JSON.parse(readFileSync(join(REPO, 'crates/deep-app/copy/en.json'), 'utf8')) as Record<string, string>)['arming.hold_still']!;
}

const cardOf = (s: Snapshot) => byId(s, CARD);
const cardWords = (s: Snapshot): string[] => {
  const card = cardOf(s);
  return card ? flat(card).flatMap((n) => [n.name ?? '', typeof n.value === 'string' ? n.value : '']).filter(Boolean) : [];
};

async function answersIn(r: Replica): Promise<Stored[]> {
  const reply = await r.must('reading the replica\'s record (stored)', { call: 'stored' });
  return (reply.events as Stored[]).filter((e) => e.kind === 'ask.answered');
}

async function cardReaches(r: Replica, value: string, ms: number): Promise<boolean> {
  const reply = await r.call({ call: 'wait_for', locator: { id: CARD }, wait_for: { state: 'value', value }, timeout: ms });
  return reply.ok === true;
}

async function answerTenInTurn(r: Replica, asks: FixtureAsk[], key: string, note: string): Promise<string[]> {
  const failures: string[] = [];
  const pressed = new Map<string, string>();
  await r.open(askAddress(asks[0]!.handle));
  for (let turn = 1; turn <= asks.length; turn++) {
    const shown = await r.see();
    const ask = asks.find((a) => askAddress(a.handle) === shown.address && !pressed.has(a.handle));
    if (!ask) { failures.push(`turn ${turn}: the window shows ${said(shown.address)}, not the page of a fixture ask still open`); break; }
    const at = cardOf(shown.snapshot)?.bounds;
    if (!at) { failures.push(`turn ${turn}: ${ask.handle}'s page draws no ${CARD}`); break; }
    const moved = (when: string, s: Snapshot): void => {
      const now = cardOf(s)?.bounds;
      if (now && said(now) !== said(at)) failures.push(`turn ${turn}: ${ask.handle}'s card moved ${when}, from ${said(at)} to ${said(now)}`);
    };
    if (cardOf(shown.snapshot)?.value === 'armed') failures.push(`turn ${turn}: ${ask.handle}'s card read armed the moment it was presented`);

    await r.click({ id: `card-option:${ask.second}` }, `an early click on ${ask.handle}'s ${ask.second}`);
    const early = await r.see();
    moved('after a click before it armed', early.snapshot);
    if (!cardWords(early.snapshot).some((w) => w.includes(note))) failures.push(`turn ${turn}: a click on ${ask.handle}'s card before it armed didn't show "${note}": the card says ${said(cardWords(early.snapshot))}`);
    if (!(await cardReaches(r, 'armed', ARMS_WITHIN_MS))) { failures.push(`turn ${turn}: after a click before it armed, ${ask.handle}'s card never armed: it reads ${said(cardOf((await r.see()).snapshot)?.value)}`); break; }
    const afterEarly = (await answersIn(r)).filter((e) => e.subject === ask.handle);
    if (afterEarly.length) failures.push(`turn ${turn}: a click on ${ask.handle}'s ${ask.second} before its card armed wrote ${said(afterEarly)}`);
    moved('once it armed', (await r.see()).snapshot);

    await r.must(`a press down on the list and up on ${ask.handle}'s ${ask.first}`, { call: 'act', locator: { id: 'list' }, act: { kind: 'drag', to: { id: `card-option:${ask.first}` } } });
    await r.wait(700);
    const dragged = await r.see();
    moved('after a press that went down off it', dragged.snapshot);
    if (dragged.address !== shown.address) failures.push(`turn ${turn}: a press down on the list and up on ${ask.handle}'s card left its page for ${said(dragged.address)}`);
    const offCard = (await answersIn(r)).filter((e) => !pressed.has(String(e.subject)));
    if (offCard.length) failures.push(`turn ${turn}: a press that went down on the list and up on ${ask.handle}'s card wrote ${said(offCard)}`);

    if (!(await cardReaches(r, 'armed', ARMS_WITHIN_MS))) { failures.push(`turn ${turn}: ${ask.handle}'s card isn't armed for its click: it reads ${said(cardOf((await r.see()).snapshot)?.value)}`); break; }
    await r.click({ id: `card-option:${ask.first}` }, `a click on ${ask.handle}'s armed ${ask.first}`);
    pressed.set(ask.handle, ask.first);
    if (!(await cardReaches(r, 'answered', ANSWERED_WITHIN_MS))) failures.push(`turn ${turn}: a click on ${ask.handle}'s armed ${ask.first}, the OS confirming you, never answered its card: it reads ${said(cardOf((await r.see()).snapshot)?.value)}`);
    await r.wait(200);
    moved('once answered', (await r.see()).snapshot);
    const answers = await answersIn(r);
    const landed = answers.map((e) => ({ ask: e.subject, answer: e.data?.answer }));
    const wanted = [...pressed].map(([handle, option]) => ({ ask: handle, answer: option }));
    const sort = (l: { ask: unknown }[]) => [...l].sort((a, b) => String(a.ask).localeCompare(String(b.ask)));
    if (said(sort(landed)) !== said(sort(wanted))) { failures.push(`turn ${turn}: after the click on ${ask.handle}'s ${ask.first} the record holds the answers ${said(landed)}, not one for each pressed card: ${said(wanted)}`); break; }

    if (turn < asks.length) await r.press(key);
  }
  if (pressed.size !== asks.length) failures.push(`only ${pressed.size} of the ${asks.length} fixture asks were answered in turn`);
  return failures;
}

test(`${CRITERION} in the replica at the reference window ten fixture asks are answered in turn by click and the Next ask key: an early click writes nothing and shows the hold-still note, the card never moves, and no answer lands off the card pressed down on`, async () => {
  const asks = fixtureAsks();
  const key = nextAskKey();
  const note = holdStillNote();
  const r = await Replica.start();
  try {
    await r.launch({ from: 'fixture', fixture: FIXTURE, center: 'deepbuild/needs-you', size: [...REFERENCE] });
    const failures = await answerTenInTurn(r, asks, key, note);
    expect(failures, `${CRITERION}\n${failures.join('\n')}`).toEqual([]);
  } finally {
    await r.stop();
  }
}, 30 * MIN);
