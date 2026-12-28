import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  begin, continuedOf, endAgents, events, freePort, hook, inbox, listen, MINUTE, networkStop, newSession, rows, rpc, SECOND, sessionRows, stopOf, stoppedSession, tasks, typedTurn, until, waiter, wakeTurn,
  withHub, writeClaudeEnv, type Ev, type Hub, type Listener, type Obj, type Session,
} from '../85/hub/helpers.ts';

const TAG = '#85.0fa0b6d4';
const OFFLINE_TAG = '#1531.d143aa65';
const RAISED = 15 * SECOND;
const TRY_EVERY = 5 * SECOND;
const NEXT_TRY = TRY_EVERY + 2 * SECOND;
const RESUME = 30 * SECOND;
const hostOf = (port: number) => `127.0.0.1:${port}`;
const baseUrl = (port: number) => `http://${hostOf(port)}`;
const minutesAgo = (minutes: number) => Date.now() - minutes * MINUTE;

function asksRaisedFor(hub: Hub, sessions: Session[], host: string): Obj[] {
  const names = (e: Ev) => {
    const text = JSON.stringify(e.data);
    return sessions.some((s) => e.session === s.id || text.includes(s.id) || text.includes(s.id.replaceAll('-', ''))) || text.includes(host) || /network|offline|reconnect/i.test(text);
  };
  return events(hub, 'ask.created').filter(names).map((e) => ({ ask: `ask:${e.id}`, kind: e.data.kind, question: e.data.question, owner: e.data.owner }));
}

async function rowWords(hub: Hub, s: Session): Promise<string> {
  const listed = ((await rpc(hub, 'rows.read')).rows as Obj[]).filter((r) => r.session === s.id);
  const own = (await sessionRows(hub)).filter((r) => r.id === s.id);
  return JSON.stringify([...listed, ...own]);
}

async function expectRowOffline(hub: Hub, s: Session): Promise<void> {
  const offline = await until(async () => /offline/i.test(await rowWords(hub, s)), RAISED);
  expect(offline, `the session's row reads offline: ${await rowWords(hub, s)}`).toBe(true);
}

async function expectNoAsk(hub: Hub, sessions: Session[], host: string): Promise<void> {
  expect(asksRaisedFor(hub, sessions, host), 'an offline Mac raises no ask').toEqual([]);
  expect((await inbox(hub)).filter((r) => sessions.some((s) => JSON.stringify(r).includes(s.id)) || /network|offline|reconnect/i.test(JSON.stringify(r))), 'and nothing about it is in Needs you').toEqual([]);
}

async function settledOffline(hub: Hub, sessions: Session[], host: string): Promise<void> {
  const everyOffline = async () => (await Promise.all(sessions.map(async (s) => /offline/i.test(await rowWords(hub, s))))).every(Boolean);
  await until(async () => asksRaisedFor(hub, sessions, host).length > 0 || (await everyOffline()), RAISED);
  await expectNoAsk(hub, sessions, host);
  for (const s of sessions) await expectRowOffline(hub, s);
}

function brokenBy(hub: Hub, sessions: Session[], host: string): string | undefined {
  const asks = asksRaisedFor(hub, sessions, host);
  if (asks.length) return `an ask: ${JSON.stringify(asks)}`;
  const went = sessions.find((s) => continuedOf(hub, s).length > 0);
  return went ? `a continue into ${went.id}` : undefined;
}

const failedTurns = (hub: Hub, s: Session) => events(hub, 'agent.stop', s.id).filter((e) => e.data.outcome === 'failed').length;
const finishedTurns = (hub: Hub, s: Session) => events(hub, 'agent.stop', s.id).filter((e) => e.data.outcome === 'finished').length;
const stopsLanded = (hub: Hub, s: Session, count: number) => until(() => events(hub, 'agent.stop', s.id).length >= count, RAISED);

async function firstTry(opened: Listener): Promise<number> {
  // deadline: #85's value, the hub tries the same host every 5 s, so the first try reaches the opened port within 7 s
  const tried = await until(() => opened.connections[0], NEXT_TRY);
  expect(tried, 'the hub tries the same host every 5 s').toBeDefined();
  return tried!;
}

async function allContinuedOnce(hub: Hub, sessions: Session[], from: number): Promise<void> {
  for (const s of sessions) {
    // deadline: #85's value, each session carries on within 30 s of the try that reached the host
    const continued = await until(() => continuedOf(hub, s)[0], Math.max(1, from + RESUME - Date.now()));
    expect(continued, 'the session carries on by itself once the network is back, within 30 s of the try that reached the host').toBeDefined();
  }
}

async function agreeAcrossTheHub<T>(hub: Hub, read: () => T, what: string): Promise<T> {
  const first = JSON.stringify(read());
  await rpc(hub, 'rows.read');
  expect(JSON.stringify(read()), `${what}: two reads around the hub's next settled read agree`).toBe(first);
  return read();
}

function standIn(hub: Hub, s: Session, online: () => boolean): { wakes: Obj[]; end: () => void } {
  const wakes: Obj[] = [];
  let ended = false;
  let current: { end: () => void } | undefined;
  const next = (): void => {
    if (ended) return;
    const wait = waiter(hub, s.id);
    current = wait;
    void wait.woken.then(async (woken) => {
      if (ended || typeof woken?.text !== 'string') return;
      wakes.push(woken);
      const stops = events(hub, 'agent.stop', s.id).length;
      const turn = await wakeTurn(hub, s, woken.text);
      if (online()) await hook(hub, s, 'Stop', { prompt_id: turn, stop_hook_active: false, last_assistant_message: 'Done.' });
      else await networkStop(hub, s, turn);
      await stopsLanded(hub, s, stops + 1);
      next();
    }).catch(() => undefined);
  };
  next();
  return { wakes, end: () => { ended = true; current?.end(); } };
}

const turnEndedAfterContinue = (hub: Hub, s: Session) => rows(hub,
  `SELECT 1 FROM events e WHERE e.session_id = ? AND e.kind = 'agent.stop' AND e.log_pos > (SELECT max(log_pos) FROM events WHERE session_id = ? AND kind = 'session.continued') LIMIT 1`, s.id, s.id).length > 0;

function hubProcesses(): number[] {
  const table = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8' }).trim().split('\n').map((line) => {
    const [pid, ppid, ...command] = line.trim().split(/\s+/);
    return { pid: Number(pid), ppid: Number(ppid), command: command.join(' ') };
  });
  const found = table.filter((p) => p.ppid === process.pid && / hub run$/.test(p.command)).map((p) => p.pid);
  for (let at = 0; at < found.length; at++) for (const p of table) if (p.ppid === found[at]) found.push(p.pid);
  return found;
}

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function quietBeforeEnd(hub: Hub, sessions: Session[]): Promise<void> {
  const continued = sessions.filter((s) => continuedOf(hub, s).length > 0);
  // deadline: a turn a continue started ends with a stop that lands within the 15 s a stop takes; none started leaves it to the processes below
  await until(() => continued.every((s) => turnEndedAfterContinue(hub, s)), RAISED);
  const started = hubProcesses();
  await hub.stop();
  endAgents();
  // deadline: the hub and every process it started exit once the hub has stopped
  if (await until(() => started.every((pid) => !alive(pid)), RAISED)) return;
  for (const pid of started.filter(alive)) process.kill(pid, 'SIGTERM');
  // deadline: a process stopped by its PID exits before the home folder is removed
  await until(() => started.every((pid) => !alive(pid)), RAISED);
}

interface Plant { spendWhileOffline?: boolean }

async function offlineForTenMinutes(plant: Plant = {}): Promise<void> {
  const port = await freePort();
  let listener: Listener | undefined;
  try {
    await withHub((home) => writeClaudeEnv(home, { ANTHROPIC_BASE_URL: baseUrl(port) }), async (hub) => {
      const stamp = minutesAgo(9);
      const offFor = 10 * MINUTE + 5 * SECOND;
      const s = newSession(hub, 'folder-a');
      const first = await begin(hub, s, stamp - 10 * SECOND);
      await hook(hub, s, 'Stop', { prompt_id: first, stop_hook_active: false, last_assistant_message: 'Done.' }, stamp - 8 * SECOND);
      await stopsLanded(hub, s, 1);
      const agent = standIn(hub, s, () => listener !== undefined);
      try {
        await networkStop(hub, s, await typedTurn(hub, s, 'run them again', stamp - SECOND), stamp);
        expect(await stopsLanded(hub, s, 2), 'the stop is recorded').toBe(true);
        await settledOffline(hub, [s], hostOf(port));
        const atStop = failedTurns(hub, s);
        expect(atStop, 'the stop is one turn that ended failed').toBe(1);
        if (plant.spendWhileOffline) await networkStop(hub, s, await wakeTurn(hub, s, 'Continue from where you left off.'));
        // deadline: #1531's 10 minutes must pass on the real clock, since the hub records no reading of a stop's age; a continue, an ask or a wake ends it early
        const offWindow = await until(() => (Date.now() > stamp + offFor ? 'over 10 minutes' : brokenBy(hub, [s], hostOf(port)) ?? (agent.wakes.length ? 'a wake' : undefined)), stamp + offFor + RAISED - Date.now());
        const returning = failedTurns(hub, s);
        expect(returning, `the attempt count is unchanged when the network returns: ${returning} turns ended failed, against ${atStop} at the stop`).toBe(atStop);
        await expectNoAsk(hub, [s], hostOf(port));
        expect(continuedOf(hub, s), 'no continue while the network is off').toEqual([]);
        expect(agent.wakes, 'and nothing wakes the session').toEqual([]);
        expect(offWindow, 'the network has been off for over 10 minutes since the stop').toBe('over 10 minutes');
        await expectRowOffline(hub, s);

        listener = await listen(port);
        const opened = listener;
        const tried = await firstTry(opened);
        await allContinuedOnce(hub, [s], tried);
        const woken = await until(() => agent.wakes[0], RAISED);
        expect(woken?.session, 'the waiter wakes its session with nothing typed').toBe(s.id);
        expect(await until(() => finishedTurns(hub, s) >= 2, RAISED), "the continue's turn ends normally").toBe(true);
        expect((await agreeAcrossTheHub(hub, () => continuedOf(hub, s).length, 'the continues')), 'it continues once').toBe(1);
        expect(agent.wakes.length, 'and is woken once').toBe(1);
        expect(failedTurns(hub, s), `the attempt count is unchanged after the network returns: ${failedTurns(hub, s)} turns ended failed, against ${atStop} at the stop`).toBe(atStop);
        expect(opened.bytes(), 'the try carries nothing').toBe(0);
        await expectNoAsk(hub, [s], hostOf(port));
        expect(events(hub, 'ask.answered'), 'nothing typed').toEqual([]);
        await quietBeforeEnd(hub, [s]);
      } finally {
        agent.end();
      }
    });
  } finally {
    await listener?.close();
  }
}

afterEach(() => endAgents());

describe('an offline Mac waits with no ask, on the real hub', () => {
  it(`${TAG} sessions in different folders stopped by an unreachable host wait with no ask, their rows reading offline, and each carries on once by itself when a real connection succeeds`, async () => {
    const port = await freePort();
    let listener: Listener | undefined;
    try {
      await withHub((home) => writeClaudeEnv(home, { ANTHROPIC_BASE_URL: baseUrl(port) }), async (hub) => {
        const a = newSession(hub, 'folder-a');
        const first = await begin(hub, a);
        await hook(hub, a, 'Stop', { prompt_id: first, stop_hook_active: false, last_assistant_message: 'Done.' });
        await stopsLanded(hub, a, 1);
        const wait = waiter(hub, a.id);
        let wake: Obj | undefined;
        void wait.woken.then((v) => { wake = v; });
        await networkStop(hub, a, await typedTurn(hub, a, 'run them again'));
        const sessions = [a, await stoppedSession(hub, 'folder-b'), await stoppedSession(hub, 'elsewhere/folder-c')];
        try {
          for (const s of sessions) expect(await stopOf(hub, s), 'each stop is recorded').toBeDefined();
          await settledOffline(hub, sessions, hostOf(port));
          // deadline: a refused try on the closed port leaves no trace to count, so the window is one of #85's 5 s tries with delivery; a continue, an ask or a wake ends it early
          const broke = await until(() => brokenBy(hub, sessions, hostOf(port)) ?? (wake ? 'a wake' : undefined), NEXT_TRY);
          expect(broke, 'nothing carries on or asks while the network is down').toBeUndefined();
          for (const s of sessions) expect(continuedOf(hub, s), 'no continue while the network is down').toEqual([]);
          expect(wake, 'and the waiter still waits').toBeUndefined();

          listener = await listen(port);
          const opened = listener;
          const tried = await firstTry(opened);
          await allContinuedOnce(hub, sessions, tried);
          const woken = await until(() => wake, RAISED);
          expect(woken?.session, 'the waiter wakes its session with nothing typed').toBe(a.id);
          expect(woken?.text, 'with the continue').toEqual(expect.any(String));

          const count = opened.connections.length;
          // deadline: a host tried again would be tried within one more of #85's 5 s tries with delivery; a further connection ends it early
          const again = await until(() => opened.connections.length > count, NEXT_TRY);
          expect(again, 'a host reached is not tried again').toBeUndefined();
          expect(opened.connections.length, 'a host reached is not tried again').toBe(count);
          expect(opened.bytes(), 'the try carries nothing').toBe(0);
          for (const s of sessions) expect(continuedOf(hub, s).length, 'each session continues once').toBe(1);
          expect(events(hub, 'ask.answered'), 'nothing typed').toEqual([]);
          await expectNoAsk(hub, sessions, hostOf(port));
          expect(await inbox(hub), 'Needs you is empty').toEqual([]);
          await quietBeforeEnd(hub, sessions);
        } finally {
          wait.end();
        }
      });
    } finally {
      await listener?.close();
    }
  }, 120_000);

  it(`${TAG} with the port listening at the stop leaves it to the service: one automatic continue and no task`, async () => {
    const listener = await listen();
    try {
      await withHub((home) => writeClaudeEnv(home, { ANTHROPIC_BASE_URL: baseUrl(listener.port) }), async (hub) => {
        const s = await stoppedSession(hub, 'folder-a');
        expect(await until(() => listener.connections[0], RAISED), 'the hub tried the host').toBeDefined();
        expect((await stopOf(hub, s))?.data.owner, "a connection that succeeds leaves it the service's").toBe('service');
        const continued = await until(() => continuedOf(hub, s)[0], RAISED);
        expect(continued?.data.because, 'its one automatic continue').toBe('transient');
        // deadline: a second continue or try would follow within one more of #85's 5 s tries with delivery; either ends it early
        const second = await until(() => continuedOf(hub, s).length > 1 || listener.connections.length > 1, NEXT_TRY);
        expect(second, 'nothing follows the one continue').toBeUndefined();
        expect(continuedOf(hub, s).length, 'exactly one').toBe(1);
        expect(tasks(hub), 'no task').toEqual([]);
        expect(await inbox(hub), 'nothing in Needs you').toEqual([]);
        expect(listener.connections.length, 'one try, for the one stop').toBe(1);
        expect(listener.bytes(), 'the try carries nothing').toBe(0);
        await quietBeforeEnd(hub, [s]);
      });
    } finally {
      await listener.close();
    }
  }, 120_000);

  it(`${TAG} leaves a stop stamped over 10 minutes old on a closed port stopped with its cause and no continue, while a fresh stop on it waits offline with no ask`, async () => {
    const port = await freePort();
    await withHub((home) => writeClaudeEnv(home, { ANTHROPIC_BASE_URL: baseUrl(port) }), async (hub) => {
      const old = await stoppedSession(hub, 'folder-old', minutesAgo(11));
      expect(await stopOf(hub, old), 'the old stop is recorded').toBeDefined();
      const fresh = await stoppedSession(hub, 'folder-fresh');
      expect(await stopOf(hub, fresh), 'the fresh stop is recorded').toBeDefined();
      await settledOffline(hub, [fresh], hostOf(port));
      await expectNoAsk(hub, [old, fresh], hostOf(port));
      expect((await stopOf(hub, old))?.data.owner, "a stop past the 10 minutes isn't made yours").not.toBe('you');
      expect(tasks(hub), 'it raises no task').toEqual([]);
      expect(continuedOf(hub, old), 'and starts no continue').toEqual([]);
      const row = (await sessionRows(hub)).find((r) => JSON.stringify(r).includes(old.id));
      expect(row?.cause, 'it stays stopped with its cause on its row').toBe('timed_out');
      expect(continuedOf(hub, fresh), 'the fresh stop waits for the network').toEqual([]);
      expect(continuedOf(hub, old), 'and the old stop never continues').toEqual([]);
    });
  }, 120_000);

  it(`${TAG} doesn't try the host for a stop stamped over 10 minutes old, while a fresh stop does`, async () => {
    const listener = await listen();
    try {
      await withHub((home) => writeClaudeEnv(home, { ANTHROPIC_BASE_URL: baseUrl(listener.port) }), async (hub) => {
        const old = await stoppedSession(hub, 'folder-old', minutesAgo(11));
        const fresh = await stoppedSession(hub, 'folder-fresh');
        expect(await until(() => listener.connections[0], RAISED), 'a fresh stop on the same hub is tried').toBeDefined();
        expect(await until(() => continuedOf(hub, fresh)[0], RAISED), "the fresh stop's one continue lands after both stops were taken in").toBeDefined();
        expect(listener.connections.length, 'no try for the old stop').toBe(1);
        await quietBeforeEnd(hub, [old, fresh]);
      });
    } finally {
      await listener.close();
    }
  }, 120_000);

  it(`${TAG} while the port stays closed through several tries, the row keeps reading offline, no ask is raised and nothing continues`, async () => {
    const port = await freePort();
    await withHub((home) => writeClaudeEnv(home, { ANTHROPIC_BASE_URL: baseUrl(port) }), async (hub) => {
      const s = await stoppedSession(hub, 'folder-a');
      expect(await stopOf(hub, s), 'the stop is recorded').toBeDefined();
      await settledOffline(hub, [s], hostOf(port));
      // deadline: refused tries on the closed port leave no trace to count, so the window is two of #85's 5 s tries and a second; a continue or an ask ends it early
      const broke = await until(() => brokenBy(hub, [s], hostOf(port)), 2 * TRY_EVERY + SECOND);
      expect(broke, 'nothing carries on or asks through more tries').toBeUndefined();
      await expectRowOffline(hub, s);
      await expectNoAsk(hub, [s], hostOf(port));
      expect(continuedOf(hub, s), 'no continue').toEqual([]);
    });
  }, 120_000);

  it(`${TAG} sessions waiting offline still carry on once after a hub restart when the network is back`, async () => {
    const port = await freePort();
    let listener: Listener | undefined;
    try {
      await withHub((home) => writeClaudeEnv(home, { ANTHROPIC_BASE_URL: baseUrl(port) }), async (hub) => {
        const sessions = [await stoppedSession(hub, 'folder-a'), await stoppedSession(hub, 'folder-b')];
        for (const s of sessions) expect(await stopOf(hub, s), 'each stop is recorded').toBeDefined();
        await settledOffline(hub, sessions, hostOf(port));
        await hub.restart();
        // deadline: a refused try on the closed port leaves no trace to count, so the window is one of #85's 5 s tries and a second after the restart; a continue or an ask ends it early
        const broke = await until(() => brokenBy(hub, sessions, hostOf(port)), TRY_EVERY + SECOND);
        expect(broke, "a closed port doesn't continue them after the restart").toBeUndefined();
        for (const s of sessions) expect(continuedOf(hub, s), "a closed port doesn't continue them after the restart").toEqual([]);
        await expectNoAsk(hub, sessions, hostOf(port));
        listener = await listen(port);
        const opened = listener;
        // deadline: #85's value, the hub tries the same host every 5 s, so the first try reaches the opened port within 7 s
        const tried = await until(() => opened.connections[0], NEXT_TRY);
        expect(tried, 'the hub rebuilt its tries from the record').toBeDefined();
        await allContinuedOnce(hub, sessions, tried!);
        // deadline: a second continue would follow within one more of #85's 5 s tries with delivery; one ends it early
        const second = await until(() => sessions.some((s) => continuedOf(hub, s).length > 1), NEXT_TRY);
        expect(second, 'nothing follows the one continue').toBeUndefined();
        for (const s of sessions) expect(continuedOf(hub, s).length, 'each continues once').toBe(1);
        await quietBeforeEnd(hub, sessions);
      });
    } finally {
      await listener?.close();
    }
  }, 120_000);

  it(`${TAG} tries HTTPS_PROXY over ANTHROPIC_BASE_URL`, async () => {
    const proxyPort = await freePort();
    const base = await listen();
    let proxy: Listener | undefined;
    try {
      await withHub((home) => writeClaudeEnv(home, { HTTPS_PROXY: baseUrl(proxyPort), ANTHROPIC_BASE_URL: baseUrl(base.port) }), async (hub) => {
        const s = await stoppedSession(hub, 'folder-a');
        expect(await stopOf(hub, s), 'the stop is recorded').toBeDefined();
        await settledOffline(hub, [s], hostOf(proxyPort));
        expect(continuedOf(hub, s), 'the base URL listens and the proxy does not: only trying the proxy keeps it waiting').toEqual([]);
        expect(base.connections, 'the base URL is never tried').toEqual([]);
        proxy = await listen(proxyPort);
        const opened = proxy;
        const tried = await firstTry(opened);
        await allContinuedOnce(hub, [s], tried);
        expect(base.connections, 'the base URL is still never tried').toEqual([]);
        await quietBeforeEnd(hub, [s]);
      });
    } finally {
      await base.close();
      await proxy?.close();
    }
  }, 120_000);

  it(`${OFFLINE_TAG} with the network off for 10 minutes mid-run, the row reads offline, no ask is raised, and the attempt count is unchanged when the network returns`, async () => {
    await offlineForTenMinutes();
  }, 240_000);

  it(`${OFFLINE_TAG} a planted flow that spends an attempt while offline fails, naming the count`, async () => {
    await expect(offlineForTenMinutes({ spendWhileOffline: true })).rejects.toThrow(/the attempt count is unchanged when the network returns: 2 turns ended failed, against 1 at the stop/);
  }, 240_000);
});
