import { afterAll, describe, expect, it } from 'vitest';
import {
  TAG, checkout, endAgents, eventually, fromReadBeforeApp, idleAfterQuestion, newSession, noteFromApp, noteWords, promptsShown, recorded, requestId, typedInTerminal, waiter, wakeTurn, within, withHub,
  type Hub, type Session,
} from './helpers.ts';

afterAll(endAgents);

const WAKE_MS = 15_000;
const RECORD_MS = 15_000;
const QUESTION = 'Which file holds the cart total?';

async function expectRecordedFromApp(hub: Hub, s: Session, text: string, request: string, route: string): Promise<void> {
  const prompts = await eventually(() => recorded(hub, 'user.ask', s.id), (all) => all.some((e) => e.data.request === request || String(e.data.text ?? '').includes(text)), RECORD_MS);
  const asPerson = prompts.filter((e) => e.data.from === 'person' && String(e.data.text ?? '').includes(text));
  expect(asPerson.map((e) => ({ from: e.data.from, request: e.data.request ?? null })), `the note sent from the app ("${text}", request ${request}), ${route}, must never be recorded as your typed words (from: person, no request ID); the session's user.ask events: ${promptsShown(prompts)}`).toEqual([]);
  const fromApp = prompts.filter((e) => e.data.from === 'app' && e.data.request === request);
  expect(fromApp.length, `the note sent from the app ("${text}", request ${request}), ${route}, must be recorded as user.ask with from: app and request ${request}; the session's user.ask events: ${promptsShown(prompts)}`).toBeGreaterThan(0);
  const note = fromApp[0]!;
  const tasks = (note.data.tasks ?? []) as string[];
  expect(tasks.length, `the note sent from the app ("${text}", request ${request}) asks for changed behavior, so its user.ask opens a task as a typed prompt would; its user.ask: ${promptsShown([note])}`).toBeGreaterThan(0);
  const created = await eventually(() => recorded(hub, 'task.created'), (all) => all.some((e) => e.data.task_ref === tasks[0]), RECORD_MS);
  expect(created.filter((e) => e.data.task_ref === tasks[0]).length, `the note sent from the app ("${text}", request ${request}) opens task ${tasks[0]}: a task.created names it; task.created events: ${JSON.stringify(created.map((e) => e.data))}`).toBeGreaterThan(0);
  expect(fromReadBeforeApp(note), `a reader built against user.ask's minor before app reads the note's from ("${text}", request ${request}) as unknown; its user.ask: ${promptsShown([note])}`).toBe('unknown');
}

describe(`${TAG} a note sent from the app over the hub's socket is recorded as user.ask from: app with its delivery's request ID, and opens a task as a typed prompt would`, () => {
  it(`${TAG} the waiter delivers the note to an idle Claude Code session: its wake's prompt is recorded user.ask from: app with the note's request ID, opens a task, and reads as from: unknown at user.ask's minor before app`, async () => {
    await withHub(async (hub) => {
      const s = newSession(hub, checkout(hub.home, 'shop'));
      await idleAfterQuestion(hub, s);
      const wait = waiter(hub, s.id);
      await wait.sent;
      const text = noteWords();
      const request = requestId();
      await noteFromApp(hub, s.id, text, request);
      const woken = await within(wait.woken, WAKE_MS);
      expect(String(woken?.text ?? ''), `precondition: the waiter wakes the idle session with the note ("${text}", request ${request}): ${JSON.stringify(woken)}`).toContain(text);
      await wakeTurn(hub, s, String(woken!.text));
      await expectRecordedFromApp(hub, s, text, request, 'delivered by the waiter to the idle session');
    });
  }, 180_000);

  it(`${TAG} prompt context carries the note at the session's next prompt: the note is recorded user.ask from: app with its request ID, opens a task, and reads as from: unknown at user.ask's minor before app`, async () => {
    await withHub(async (hub) => {
      const s = newSession(hub, checkout(hub.home, 'shop'));
      await idleAfterQuestion(hub, s);
      const text = noteWords();
      const request = requestId();
      await noteFromApp(hub, s.id, text, request);
      const next = await typedInTerminal(hub, s, QUESTION);
      expect(JSON.stringify(next.reply ?? null), `precondition: the reply to the next prompt ("${QUESTION}") carries the note ("${text}", request ${request}) as its context`).toContain(request);
      await expectRecordedFromApp(hub, s, text, request, 'carried by prompt context at the next prompt');
    });
  }, 180_000);
});
