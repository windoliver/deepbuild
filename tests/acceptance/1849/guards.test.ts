import '../55/env.ts';
import { afterEach, expect, it } from 'vitest';
import { answer, asksNaming, cleanup, events, turnStarts, waitFor, within, type Ev, type Line } from '../55/helpers.ts';
import {
  AC, allowOf, answersTo, asks, copilotThroughPaseo, denialOf, denialWaited, guardWords, requestNamed, shellRequest, spooledFor, stopTheHub, told, type World,
} from './world.ts';

afterEach(cleanup, 120_000);

const PROMPT = 'Tidy the build folder, then run the checks.';
const ANSWERED_MS = 30_000;
const lastPos = async (w: World): Promise<number> => (await events(w.home)).at(-1)?.log_pos ?? 0;
const responseText = (call: Line): string => JSON.stringify(call.args?.response ?? null);

it(`${AC.killByName} a Copilot agent through paseo asks to run pkill -f node: with the hub up the plugin's answer denies it naming no-kill-by-name, and with the hub stopped the plugin denies it in paseo with that entry's words`, async () => {
  const w = await copilotThroughPaseo();
  await turnStarts(w.host, w.f, 't1', PROMPT);

  const up = shellRequest(w.f, 'Bash', 'pkill -f node');
  await asks(w, up);
  const denied = await denialWaited(w, up, ANSWERED_MS);
  expect(denied, `${AC.killByName} with the hub up, ${requestNamed(w, up)} must be denied in paseo through respondToPermission, the answer naming no-kill-by-name; ${await told(w, up)}`).toBeDefined();
  expect(responseText(denied!), `${AC.killByName} with the hub up, the denial of ${requestNamed(w, up)} names no-kill-by-name`).toContain('no-kill-by-name');

  const words = guardWords(w.home, 'no-kill-by-name');
  await stopTheHub(w);
  const down = shellRequest(w.f, 'Bash', 'pkill -f node');
  await asks(w, down);
  const held = await denialWaited(w, down, ANSWERED_MS);
  expect(held, `${AC.killByName} with the hub stopped, ${requestNamed(w, down)} must be denied in paseo by the plugin itself, since no-kill-by-name is fail_closed; ${await told(w, down)}`).toBeDefined();
  const message = String(held!.args.response.message ?? '');
  expect(message, `${AC.killByName} with the hub stopped, the plugin's denial of ${requestNamed(w, down)} says no-kill-by-name's reason`).toContain(words.reason);
  expect(message, `${AC.killByName} with the hub stopped, the plugin's denial of ${requestNamed(w, down)} says no-kill-by-name's next step`).toContain(words.next_step);
}, 400_000);

it(`${AC.asBefore} the same agent's ls -la is answered as before: asked with the hub up and never denied by a guard, allowed from the decision your yes saved, and left to paseo's own prompt with the hub stopped`, async () => {
  const w = await copilotThroughPaseo();
  await turnStarts(w.host, w.f, 't1', PROMPT);

  const before = await lastPos(w);
  const first = shellRequest(w.f, 'Bash', 'ls -la');
  await asks(w, first);
  const ask = await within(ANSWERED_MS, async () => asksNaming((await events(w.home)).filter((e) => e.log_pos > before), 'ls -la')[0]);
  expect(denialOf(w, first), `${AC.asBefore} ${requestNamed(w, first)} matches no guard entry, so nothing denies it; ${await told(w, first)}`).toBeUndefined();
  expect(ask, `${AC.asBefore} ${requestNamed(w, first)}, which no saved decision covers yet, goes to you as an ask; ${await told(w, first)}`).toBeDefined();

  await answer(w.home, `ask:${ask!.id}`, String(((ask!.data.options as Line[])[0]!).id));
  await waitFor(() => allowOf(w, first), ANSWERED_MS, `your yes to ask:${ask!.id} answering ${requestNamed(w, first)}`)
    .catch(async (e: Error) => { throw Error(`BLOCKED: ${e.message}; ${await told(w, first)}`); });

  const again = shellRequest(w.f, 'Bash', 'ls -la');
  const decidedFrom = await lastPos(w);
  await asks(w, again);
  const allowed = await within(ANSWERED_MS, () => allowOf(w, again));
  const since = (await events(w.home)).filter((e: Ev) => e.log_pos > decidedFrom);
  expect(allowed, `${AC.asBefore} ${requestNamed(w, again)} is allowed in paseo from the decision your yes saved; ${await told(w, again)}`).toBeDefined();
  expect(denialOf(w, again), `${AC.asBefore} ${requestNamed(w, again)} is never denied by a guard`).toBeUndefined();
  expect(since.filter((e) => e.kind === 'decision.applied').map((e) => e.kind), `${AC.asBefore} ${requestNamed(w, again)} is answered from your saved decision, logged as decided for you: ${since.map((e) => e.kind).join(', ')}`).toHaveLength(1);

  await stopTheHub(w);
  const away = shellRequest(w.f, 'Bash', 'ls -la');
  await asks(w, away);
  await within(20_000, () => denialOf(w, away) || spooledFor(w.home, w.f.session).some((l) => l.payload?.request_id === away.id));
  expect(answersTo(w, away), `${AC.asBefore} with the hub stopped, ${requestNamed(w, away)}, which no fail_closed entry matches, stays with paseo's own prompt: the plugin answers nothing`).toEqual([]);
}, 400_000);

it(`${AC.shellTool} a request whose tool is named shell, with the command git stash, is read as a shell command and denied naming no-bare-stash`, async () => {
  const w = await copilotThroughPaseo();
  await turnStarts(w.host, w.f, 't1', PROMPT);

  const stash = shellRequest(w.f, 'shell', 'git stash');
  await asks(w, stash);
  const denied = await denialWaited(w, stash, ANSWERED_MS);
  expect(denied, `${AC.shellTool} paseo's facts count the tool named shell as a shell call, so ${requestNamed(w, stash)} is read as the command git stash and denied naming no-bare-stash; ${await told(w, stash)}`).toBeDefined();
  expect(responseText(denied!), `${AC.shellTool} the denial of ${requestNamed(w, stash)}, tool shell, names no-bare-stash`).toContain('no-bare-stash');
}, 400_000);
