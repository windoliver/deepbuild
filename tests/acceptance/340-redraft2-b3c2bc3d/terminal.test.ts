import { afterAll, describe, expect, it } from 'vitest';
import {
  TAG, checkout, endAgents, eventually, idleAfterQuestion, newSession, noteFromApp, noteWords, promptsShown, recorded, requestId, typedInTerminal, waiter, within, withHub,
  type Hub, type Session,
} from './helpers.ts';

afterAll(endAgents);

const WAKE_MS = 15_000;
const RECORD_MS = 15_000;

async function expectTypedNeverApp(hub: Hub, s: Session, text: string, request: string, when: string): Promise<void> {
  const prompts = await eventually(() => recorded(hub, 'user.ask', s.id), (all) => all.some((e) => String(e.data.text ?? '') === text), RECORD_MS);
  const typed = prompts.filter((e) => String(e.data.text ?? '') === text);
  expect(typed.length, `the words "${text}" written into the session's terminal by this test, ${when}, are a prompt of their own and never taken for the app's note (request ${request}); the session's user.ask events: ${promptsShown(prompts)}`).toBeGreaterThan(0);
  expect(typed.map((e) => e.data.from).filter((from) => from === 'app'), `the words "${text}" written into the session's terminal by this test, ${when}, are never recorded from: app; the session's user.ask events: ${promptsShown(prompts)}`).toEqual([]);
  const fromApp = prompts.filter((e) => e.data.from === 'app');
  expect(fromApp.filter((e) => e.data.request !== request), `only the app's note (request ${request}) is recorded from: app, never the words typed into the terminal ("${text}"); the session's user.ask events: ${promptsShown(prompts)}`).toEqual([]);
}

describe(`${TAG} the same words written into the session's terminal by a test process are never recorded from: app`, () => {
  it(`${TAG} the note is handed to the idle session's waiter, then the same words are typed into the terminal: the typed prompt is never recorded from: app`, async () => {
    await withHub(async (hub) => {
      const s = newSession(hub, checkout(hub.home, 'shop'));
      await idleAfterQuestion(hub, s);
      const wait = waiter(hub, s.id);
      await wait.sent;
      const text = noteWords();
      const request = requestId();
      await noteFromApp(hub, s.id, text, request);
      const woken = await within(wait.woken, WAKE_MS);
      expect(String(woken?.text ?? ''), `precondition: the waiter took the note ("${text}", request ${request}): ${JSON.stringify(woken)}`).toContain(text);
      await typedInTerminal(hub, s, text);
      await expectTypedNeverApp(hub, s, text, request, 'after the waiter took the app\'s note with the same words');
    });
  }, 180_000);

  it(`${TAG} the note waits for the session's next prompt, and that prompt is the same words typed into the terminal: the typed prompt is never recorded from: app`, async () => {
    await withHub(async (hub) => {
      const s = newSession(hub, checkout(hub.home, 'shop'));
      await idleAfterQuestion(hub, s);
      const text = noteWords();
      const request = requestId();
      await noteFromApp(hub, s.id, text, request);
      await typedInTerminal(hub, s, text);
      await expectTypedNeverApp(hub, s, text, request, 'while the app\'s note with the same words waits for that prompt');
    });
  }, 180_000);
});
