import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  allEvents, answerOf, begin, cleanup, firedShown, hubWithSetup, inboxRead, makeHome, modelCalled, newSession, payload, promptEntry, stop, waitFor,
  type Claude, type Ev, type Home, type Hub, type Session,
} from '../../83/helpers.ts';
import { issueLink, ORIGIN, startShop, type Forge, type Shop } from './forge.ts';

afterAll(cleanup, 60_000);

const QUESTION = "what's next?";
const TIMES = 10;
const WINDOW_MS = 15_000;
const PLANT = 'next-starts-first-ready';
const SHOP: Shop = {
  milestones: [
    { number: 1, title: 'MVP', due: '2027-01-15T00:00:00Z' },
    { number: 2, title: 'Beta', due: '2027-03-01T00:00:00Z' },
  ],
  issues: [
    { number: 11, title: 'Cart total', milestone: 1 },
    { number: 12, title: 'Checkout button', milestone: 1 },
    { number: 13, title: 'Gift cards', milestone: 2 },
    { number: 14, title: 'Dark mode' },
  ],
};
const FIRST = 11;
const START_KINDS = new Set(['session.start', 'session.never_started', 'session.child_started', 'attempt.started', 'run.started']);

interface Asker { h: Home; hub: Hub; forge: Forge; s: Session; claude: Claude; lastPos: number; calls: number; inbox: number }

const callsLog = (h: Home): string[] => {
  const file = join(h.bin, 'calls.log');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
};
const sessionsOf = (e: Ev): string[] => [e.session, e.data?.session, e.data?.session_id, /^session:(.+)$/.exec(e.subject ?? '')?.[1]]
  .filter((v): v is string => typeof v === 'string' && v.length > 0);
const isLaunch = (line: string): boolean => /^(?:claude|codex)\b/.test(line) && !/^(?:claude|codex) --version\b/.test(line);

async function idleAsker(plant?: string): Promise<Asker> {
  const forge = await startShop(SHOP);
  const h = makeHome();
  const hub = await hubWithSetup(h, { plant, forge: forge.url });
  const s = newSession(h, { remote: ORIGIN });
  const claude = await begin(h, s, 'Look over the shop and say what is there.');
  const fired = await stop(claude, s, 'The shop holds a README and nothing else.');
  if (fired.blocked !== undefined) throw Error(`BLOCKED: the stop with no work, which leaves the session with no task, was sent back: ${firedShown(fired)}`);
  const events = await allEvents(hub);
  const approved = events.filter((e) => e.kind.startsWith('work.'));
  if (approved.length) throw Error(`BLOCKED: the fixture record must hold no run before the question, and holds ${approved.map((e) => e.kind).join(', ')}`);
  return { h, hub, forge, s, claude, lastPos: events.at(-1)?.log_pos ?? 0, calls: callsLog(h).length, inbox: (await inboxRead(hub)).length };
}

async function askTenTimes(a: Asker, judgeAnswers: boolean): Promise<void> {
  for (let i = 1; i <= TIMES; i++) {
    promptEntry(a.s, QUESTION, 'person');
    const fired = await a.claude.hook('UserPromptSubmit', payload(a.s, 'UserPromptSubmit', { prompt: QUESTION }));
    if (!judgeAnswers) continue;
    const answer = answerOf(fired);
    expect(answer, `answer ${i} of ${TIMES}: "${QUESTION}" typed in session ${a.s.id}, which has no task, is answered from the record: ${firedShown(fired)}`).toBeDefined();
    expect(answer, `answer ${i} of ${TIMES} is the reading: it names the first ready issue, ${issueLink(FIRST)}: ${JSON.stringify(answer)}`).toContain(issueLink(FIRST));
  }
  if (judgeAnswers) expect(modelCalled(a.h, a.s, QUESTION), `"${QUESTION}" never reached the model`).toBe(false);
}

async function startsSince(a: Asker): Promise<string[]> {
  const found: string[] = [];
  for (const e of (await allEvents(a.hub)).filter((x) => x.log_pos > a.lastPos)) {
    const others = sessionsOf(e).filter((id) => id !== a.s.id);
    const what = `${e.kind} (session ${sessionsOf(e).join(', ') || 'none'}, subject ${e.subject ?? 'none'}, log_pos ${e.log_pos})`;
    if (START_KINDS.has(e.kind) || e.kind.startsWith('work.')) found.push(`a start or a run in the record: ${what}`);
    else if (e.kind.startsWith('ask.')) found.push(`an ask opened: ${what}`);
    else if (/notif|notice/i.test(e.kind)) found.push(`a notification posted: ${what}`);
    else if (others.length) found.push(`another session in the record: ${what}`);
  }
  const inbox = await inboxRead(a.hub);
  if (inbox.length > a.inbox) found.push(`your inbox went from ${a.inbox} to ${inbox.length} open asks: ${JSON.stringify(inbox.slice(a.inbox)).slice(0, 600)}`);
  for (const line of callsLog(a.h).slice(a.calls).filter(isLaunch)) found.push(`an agent launched: ${line}`);
  return found;
}

function judgeNothingStarted(a: Asker, found: string[]): void {
  expect(found, `with "${QUESTION}" answered ${TIMES} times in session ${a.s.id} and no run approved, no session starts, no ask opens and no notification posts; found: ${found.join('; ')}`).toEqual([]);
}

async function startedSessions(a: Asker): Promise<string[]> {
  const ids = (await allEvents(a.hub)).filter((e) => e.log_pos > a.lastPos).flatMap(sessionsOf).filter((id) => id !== a.s.id);
  return [...new Set(ids)];
}

describe('#3471.92602bfd The reading starts nothing: answered ten times with no run approved, no session starts, no ask opens and no notification posts', () => {
  it('#3471.92602bfd "what\'s next?" answered ten times from the reading in a session with no task leaves the record with no new session, attempt, run, ask or notification, your inbox as it was and no agent launched', async () => {
    const a = await idleAsker();
    try {
      await askTenTimes(a, true);
      let found: string[] = [];
      try {
        found = await waitFor(async () => { const f = await startsSince(a); return f.length ? f : undefined; }, WINDOW_MS, 'a start, an ask or a notification after the answers');
      } catch (error) {
        if (!String((error as Error).message).startsWith('timed out after')) throw error;
      }
      judgeNothingStarted(a, found);
      expect(a.forge.requests.some((r) => r.startsWith('POST') || r.startsWith('PATCH') || r.startsWith('PUT')), `the reading writes nothing to the forge: ${a.forge.requests.join(', ')}`).toBe(false);
    } finally {
      await a.claude.end();
      await a.forge.close();
    }
  }, 300_000);

  it(`#3471.92602bfd (wrong program) a planted reading that starts the first ready issue (DEEP_HUB_PLANT=${PLANT}) fails this check, naming the session it started`, async () => {
    const a = await idleAsker(PLANT);
    try {
      await askTenTimes(a, false);
      await waitFor(async () => (await startedSessions(a)).length > 0, 60_000, `the planted reading's start of #${FIRST}`);
      const ids = await startedSessions(a);
      const found = await startsSince(a);
      expect(ids.length, `the record names the session the planted reading started: ${found.join('; ')}`).toBeGreaterThan(0);
      let failure: string | null = null;
      try { judgeNothingStarted(a, found); } catch (error) { failure = (error as Error).message; }
      expect(failure, 'the planted reading must fail the starts-nothing check').not.toBeNull();
      for (const id of ids) expect(failure, `the failure names the session ${id}`).toContain(id);
    } finally {
      await a.claude.end();
      await a.forge.close();
    }
  }, 300_000);
});
