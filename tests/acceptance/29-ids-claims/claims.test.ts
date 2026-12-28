// #29.f6b33c54: "Each claim source creates exactly one claim per open ask it touched", read with the issue's Scope and
// Fields: the sources are a stop whose turn did work, `deep_claim` and `gh pr create`; never the words in the agent's
// last message, never a stop with no work since the turn began, never an answer. Every reading is the real hub's
// record (`claim.made` events, read back through its socket), driven through deep-hook, `deep mcp` and the hub process.
// README: the surface, the readings of "touched" and of a claim made inside a turn, and the twins.

import { afterEach, describe, expect, it } from 'vitest';
import { BEHAVIOR, cleanup, draftFor, makeWorld, QUESTION, RESET_EMAIL, startHub, stopHub, type Hub, type World } from '../29/h-d.ts';
import { claimsSince, headOf, listed, lockedTask, mark, Session } from './hub.ts';

const ID = '#29.f6b33c54';
/** A prompt that asks for the change and names the pull request, so `gh pr create` is a call the thread asked for. */
const WITH_PR = 'make the auth middleware reject expired tokens, then open a pull request';
const PR_URL = 'https://github.com/example/shop/pull/12';
/** A PR command whose title and body the Closes rule reads from the line itself, closing nothing. */
const PR_CREATE = "gh pr create --title 'Reject expired tokens' --body 'The auth middleware rejects expired tokens.'";
const AUTH = { from: 'return token.exp > 0;', to: 'return token.exp * 1000 > Date.now();' };
const AUTH_AGAIN = { from: 'return token.exp * 1000 > Date.now();', to: 'return token.exp * 1000 >= Date.now();' };
const USERS = { from: 'return { id };', to: 'return { id, resetEmail: true };' };
const MINUTES = 60_000;

const drafts = () => [
  draftFor(BEHAVIOR, { deliverables: ['src/auth.ts'] }),
  draftFor(RESET_EMAIL, { deliverables: ['src/users.ts'] }),
  draftFor(WITH_PR, { deliverables: ['src/auth.ts'] }),
  draftFor(QUESTION, { deliverables: ['src/auth.ts'] }),
];

let hub: Hub | undefined;
afterEach(async () => {
  if (hub) await stopHub(hub);
  hub = undefined;
  await cleanup();
});
async function world(): Promise<{ w: World; hub: Hub; s: Session }> {
  const w = makeWorld({ drafts: drafts() });
  hub = await startHub(w);
  const s = new Session(w);
  await s.start();
  return { w, hub, s };
}
/** Turn 1 of several tests: you ask for BEHAVIOR, the agent edits src/auth.ts and stops; answers the open ask's task. */
async function firstTurn(h: Hub, s: Session): Promise<{ ref: string }> {
  await s.typed(BEHAVIOR);
  const a = await lockedTask(h, s, BEHAVIOR);
  const m = await mark(h);
  await s.read('src/auth.ts');
  await s.edit('src/auth.ts', AUTH.from, AUTH.to);
  await s.stop('Expired tokens are rejected now.');
  const { byTask } = await claimsSince(h, s, m);
  expect(byTask.get(a.ref)?.length, `${ID}: turn 1's stop did work on ${a.ref}, so it makes one claim on it (the ask is open and claimable before the turn under test): ${listed(byTask)}`).toBe(1);
  return { ref: a.ref };
}

describe(`${ID} each claim source creates exactly one claim per open ask it touched`, () => {
  it(`${ID} a stop whose turn did work makes exactly one claim on the one open ask, at the worktree's commit`, async () => {
    const { w, hub: h, s } = await world();
    await s.typed(BEHAVIOR);
    const a = await lockedTask(h, s, BEHAVIOR);
    const m = await mark(h);
    await s.read('src/auth.ts');
    await s.edit('src/auth.ts', AUTH.from, AUTH.to);
    await s.stop('Want me to open the PR?');
    const { byTask } = await claimsSince(h, s, m);
    const made = byTask.get(a.ref) ?? [];
    expect(made.length, `${ID}: the stop did work on ${a.ref}, so it makes exactly one claim on it, never none and never two: ${listed(byTask)}`).toBe(1);
    expect([...byTask.keys()], `${ID}: no claim on anything but the one open ask: ${listed(byTask)}`).toEqual([a.ref]);
    expect(made[0]!.data.commit, `${ID}: the stop's claim is at the worktree's HEAD`).toBe(headOf(w));
  }, 6 * MINUTES);

  it(`${ID} a stop whose turn touched two open asks makes exactly one claim on each`, async () => {
    const { hub: h, s } = await world();
    const a = await firstTurn(h, s);
    await s.typed(RESET_EMAIL);
    const b = await lockedTask(h, s, RESET_EMAIL);
    const m = await mark(h);
    await s.edit('src/auth.ts', AUTH_AGAIN.from, AUTH_AGAIN.to);
    await s.edit('src/users.ts', USERS.from, USERS.to);
    await s.stop('Reset emails go out, and the expiry check is inclusive.');
    const { byTask } = await claimsSince(h, s, m);
    expect(byTask.get(a.ref)?.length ?? 0, `${ID}: turn 2 edited ${a.ref}'s deliverable src/auth.ts, so its stop makes exactly one claim on ${a.ref}: ${listed(byTask)}`).toBe(1);
    expect(byTask.get(b.ref)?.length ?? 0, `${ID}: turn 2 was opened for ${b.ref} and edited its deliverable src/users.ts, so its stop makes exactly one claim on ${b.ref}: ${listed(byTask)}`).toBe(1);
    expect(byTask.size, `${ID}: no claim on a task that isn't open: ${listed(byTask)}`).toBe(2);
  }, 8 * MINUTES);

  it(`${ID} a stop makes no claim on an open ask its turn didn't touch`, async () => {
    const { hub: h, s } = await world();
    const a = await firstTurn(h, s);
    await s.typed(RESET_EMAIL);
    const b = await lockedTask(h, s, RESET_EMAIL);
    const m = await mark(h);
    await s.read('src/users.ts');
    await s.edit('src/users.ts', USERS.from, USERS.to);
    await s.stop('Reset emails go out now.');
    const { byTask } = await claimsSince(h, s, m);
    expect(byTask.get(b.ref)?.length ?? 0, `${ID}: turn 2 was opened for ${b.ref} and edited only its deliverable, so its stop makes exactly one claim on ${b.ref}: ${listed(byTask)}`).toBe(1);
    expect(byTask.get(a.ref)?.length ?? 0, `${ID}: turn 2 neither came from ${a.ref}'s prompt nor touched a file its definition names (src/auth.ts), so its stop makes no claim on ${a.ref}: ${listed(byTask)}`).toBe(0);
  }, 8 * MINUTES);

  it(`${ID} a stop with no work since its turn began makes no claim, even when the last message says it is done`, async () => {
    const { hub: h, s } = await world();
    const a = await firstTurn(h, s);
    const m = await mark(h);
    // A turn no person began (another session's message), so it is no answer; no tool call in it.
    await s.peer('Status check from the coordinator: where are you?');
    await s.stop('Done: the auth middleware rejects expired tokens, finished and complete.');
    const { byTask } = await claimsSince(h, s, m);
    expect(byTask.get(a.ref)?.length ?? 0, `${ID}: a stop with no work since its turn began is never a claim, whatever its words: ${listed(byTask)}`).toBe(0);
    expect(byTask.size, `${ID}: the no-work stop makes no claim on any task: ${listed(byTask)}`).toBe(0);
  }, 8 * MINUTES);

  it(`${ID} an answer makes no claim: a typed question, read-only work, a stop`, async () => {
    const { hub: h, s } = await world();
    const a = await firstTurn(h, s);
    const m = await mark(h);
    await s.typed(QUESTION);
    await s.read('src/auth.ts');
    await s.stop('It compares the token\'s exp with the current time.');
    const { byTask } = await claimsSince(h, s, m);
    expect(byTask.get(a.ref)?.length ?? 0, `${ID}: a turn begun by a question you typed, with no edit, write or ask in it, is an answer and never a claim: ${listed(byTask)}`).toBe(0);
    expect(byTask.size, `${ID}: the answer makes no claim on any task: ${listed(byTask)}`).toBe(0);
  }, 8 * MINUTES);

  it(`${ID} deep_claim makes exactly one claim on the ask it names, and its turn's stop with no work since makes no second one`, async () => {
    const { hub: h, s } = await world();
    await s.typed(BEHAVIOR);
    const a = await lockedTask(h, s, BEHAVIOR);
    const m = await mark(h);
    await s.read('src/auth.ts');
    await s.edit('src/auth.ts', AUTH.from, AUTH.to);
    const head = await s.commit('Reject expired tokens');
    const answered = await s.deepClaim({ task_ref: a.ref });
    const handle = String(answered.claim ?? '');
    expect(handle, `${ID}: deep_claim answers the claim it made: ${JSON.stringify(answered).slice(0, 600)}`).toMatch(/^claim:[0-9A-Z]{26}$/);
    const mid = await claimsSince(h, s, m);
    expect(mid.byTask.get(a.ref)?.map((e) => `claim:${e.id}`), `${ID}: the deep_claim call itself makes exactly one claim on ${a.ref}, the one it answers: ${listed(mid.byTask)}`).toEqual([handle]);
    await s.stop('Done.');
    const { byTask } = await claimsSince(h, s, m);
    const made = byTask.get(a.ref) ?? [];
    expect(made.map((e) => `claim:${e.id}`), `${ID}: the turn's claims on ${a.ref} are exactly the one deep_claim made: its stop, with no work since, waits on that claim and makes no second one: ${listed(byTask)}`).toEqual([handle]);
    expect(made[0]?.data.commit, `${ID}: the claim is at the commit the agent made`).toBe(head);
    expect([...byTask.keys()], `${ID}: deep_claim named one ask, and no other is claimed: ${listed(byTask)}`).toEqual([a.ref]);
  }, 6 * MINUTES);

  it(`${ID} a turn that opens the pull request with gh pr create makes exactly one claim on its ask, at the PR's commit`, async () => {
    const { hub: h, s } = await world();
    await s.typed(WITH_PR);
    const a = await lockedTask(h, s, WITH_PR);
    const m = await mark(h);
    await s.read('src/auth.ts');
    await s.edit('src/auth.ts', AUTH.from, AUTH.to);
    const head = await s.commit('Reject expired tokens');
    await s.bash(PR_CREATE, () => `${PR_URL}\n`);
    await s.stop(`Opened ${PR_URL}.`);
    const { byTask } = await claimsSince(h, s, m);
    const made = byTask.get(a.ref) ?? [];
    expect(made.length, `${ID}: gh pr create and its turn's stop together make exactly one claim on ${a.ref}, never none and never one per source: ${listed(byTask)}`).toBe(1);
    expect(made[0]!.data.commit, `${ID}: the claim is at the commit the pull request opened from`).toBe(head);
    expect([...byTask.keys()], `${ID}: no other ask is claimed: ${listed(byTask)}`).toEqual([a.ref]);
  }, 6 * MINUTES);
});
