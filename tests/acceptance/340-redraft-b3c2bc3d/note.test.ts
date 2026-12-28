import { afterEach, describe, expect, it } from 'vitest';
import { getSchema } from '../../../packages/contracts/src/index.ts';
import type { JsonValue, Schema } from '../../../packages/contracts/src/index.ts';
import { serveAt } from '../../../packages/conformance/src/index.ts';
import {
  allEvents, appAsk, carrying, idleSession, pollUntil, requestId, sendNote, shown, startHub, stopHubs, tag, TAG, taskOpenedBy, typedInTerminal, waiter, wakeTurn, within,
  type Hub, type Obj, type Session,
} from './helpers.ts';

afterEach(stopHubs, 60_000);

const TEST_MS = 240_000;

const changedBehavior = (): string => `Add a retry with backoff to the upload step ${tag()}`;

async function noteTaken(hub: Hub, s: Session, words: string, request: string): Promise<void> {
  const reply = await sendNote(hub, s, words, request);
  expect(reply.error, `precondition: the hub takes the note "${words}" (request ${request}) sent over its socket with the control token: ${JSON.stringify(reply.error)}`).toBeUndefined();
}

async function wokenWith(hub: Hub, s: Session, words: string, request: string): Promise<string> {
  const wait = waiter(hub, s);
  await wait.sent;
  await noteTaken(hub, s, words, request);
  const woken = await within(wait.woken, 30_000);
  wait.end();
  expect(typeof woken?.text === 'string' && woken.text.includes(words), `precondition: the waiter of the idle session wakes it with the note "${words}" (request ${request}); it gave ${JSON.stringify(woken)}`).toBe(true);
  return String(woken!.text);
}

async function expectRecordedAppAsk(hub: Hub, words: string, request: string, route: string): Promise<Obj> {
  const { ask, seen } = await appAsk(hub, words, request);
  expect(ask, `the note "${words}" (request ${request}), ${route}, must be recorded as user.ask with from: app and request ${request}; the record's user.ask events carrying it: ${shown(seen)}`).toBeDefined();
  return ask!;
}

async function expectTaskOpened(hub: Hub, ask: Obj, words: string, request: string): Promise<void> {
  expect(Array.isArray(ask.data.tasks) && ask.data.tasks.length > 0, `the note "${words}" (request ${request}) asks for changed behavior, so its user.ask must open a task as a typed prompt would; it names tasks ${JSON.stringify(ask.data.tasks)}`).toBe(true);
  const opened = await taskOpenedBy(hub, ask);
  expect(opened, `the note "${words}" (request ${request}) must open its task ${JSON.stringify(ask.data.tasks)} with task.created, as a typed prompt would; the record's task.created events: ${shown((await allEvents(hub)).filter((e) => e.kind === 'task.created'))}`).toBeDefined();
}

function minorBeforeApp(): Schema {
  const published = structuredClone(getSchema('user.ask@1')) as Obj;
  const data = published.properties.data.properties;
  expect(data.from.enum, 'precondition: the published user.ask@1 lists app in from').toContain('app');
  data.from.enum = (data.from.enum as string[]).filter((member) => member !== 'app');
  delete data.request;
  return published as Schema;
}

describe(`${TAG} a note sent from the app is recorded as user.ask from app with its delivery's request ID`, () => {
  it(`${TAG} a note sent over the hub's socket with the control token to an idle Claude Code session, delivered by its waiter, is recorded as user.ask with from app and its request ID and opens a task as a typed prompt would`, async () => {
    const hub = await startHub();
    const s = await idleSession(hub);
    const words = changedBehavior();
    const request = requestId();
    const text = await wokenWith(hub, s, words, request);
    await wakeTurn(hub, s, text);
    const ask = await expectRecordedAppAsk(hub, words, request, 'which the waiter delivered to the idle session');
    await expectTaskOpened(hub, ask, words, request);
  }, TEST_MS);

  it(`${TAG} a note sent over the hub's socket with the control token while no waiter waits, carried as the next prompt's context, is recorded as user.ask with from app and its request ID and opens a task as a typed prompt would`, async () => {
    const hub = await startHub();
    const s = await idleSession(hub);
    const words = changedBehavior();
    const request = requestId();
    await noteTaken(hub, s, words, request);
    const next = await typedInTerminal(hub, s, 'What is left before the upload change lands?');
    expect(JSON.stringify(next.lines).includes(words), `precondition: the next prompt's context carries the note "${words}" (request ${request}); its reply was ${JSON.stringify(next.lines).slice(0, 1200)}`).toBe(true);
    const ask = await expectRecordedAppAsk(hub, words, request, 'which the next prompt\'s context carried');
    await expectTaskOpened(hub, ask, words, request);
  }, TEST_MS);

  it(`${TAG} the note's same words written into the session's terminal by a test process after its waiter woke the session are recorded person with no request ID, never app`, async () => {
    const hub = await startHub();
    const s = await idleSession(hub);
    const words = changedBehavior();
    const request = requestId();
    await wokenWith(hub, s, words, request);
    const typed = await typedInTerminal(hub, s, words);
    const prompt = await pollUntil(async () => (await allEvents(hub)).find((e) => e.kind === 'user.ask' && e.id === typed.id), 15_000);
    const seen = carrying(await allEvents(hub), words);
    expect(prompt, `precondition: the words "${words}" typed into the terminal are recorded as a user.ask; the record's user.ask events carrying them: ${shown(seen)}`).toBeDefined();
    expect(prompt!.data.from, `the words "${words}" a test process typed into the session's terminal are never the app's note (request ${request}): recorded ${JSON.stringify(prompt!.data)}`).not.toBe('app');
    expect(prompt!.data.from, `the words "${words}" typed into the session's terminal are recorded as typed by a person: ${JSON.stringify(prompt!.data)}`).toBe('person');
    expect(prompt!.data.request, `the words "${words}" typed into the session's terminal carry no delivery's request ID, not the note's ${request}: ${JSON.stringify(prompt!.data)}`).toBeUndefined();
  }, TEST_MS);

  it(`${TAG} a reader built against user.ask's minor before app reads the recorded note's from as unknown`, async () => {
    const hub = await startHub();
    const s = await idleSession(hub);
    const words = changedBehavior();
    const request = requestId();
    await noteTaken(hub, s, words, request);
    await typedInTerminal(hub, s, 'What is left before the upload change lands?');
    const ask = await expectRecordedAppAsk(hub, words, request, 'which the next prompt\'s context carried');
    const earlier = minorBeforeApp();
    const read = serveAt(earlier, ask as unknown as JsonValue) as Obj;
    expect(read.data?.from, `a reader built against user.ask's minor before app must read the note "${words}" (request ${request}), recorded ${JSON.stringify(ask.data)}, with from unknown; it read ${JSON.stringify(read.data)}`).toBe('unknown');
  }, TEST_MS);
});
