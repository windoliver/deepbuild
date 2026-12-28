import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  allEvents, answerOf, begin, claim, cleanup, edits, firedShown, headOf, hubWithSetup, inboxRead, issueUrl, makeHome, modelCalled, newSession, payload, plant, prUrl, promptEntry, receipt, req, startForge, stop, waitFor,
  type Claimed, type Claude, type Ev, type ForgeSpec, type Home, type Hub, type Line, type Session,
} from '../../83/helpers.ts';

const proxies: http.Server[] = [];
afterAll(async () => {
  for (const p of proxies.splice(0)) { p.closeAllConnections(); p.close(); }
  await cleanup();
}, 60_000);

const OWNER = 'acme';
const REPO_NAME = 'widgets';
const REMOTE = `https://github.com/${OWNER}/${REPO_NAME}.git`;
const TASK = 41;
const PR = 7;
const READY = [50, 51, 52, 53] as const;
const TITLES: Record<number, string> = { 50: 'Cart receipt', 51: 'Cart export', 52: 'Cart coupons', 53: 'Cart tax' };
const QUESTION = "what's next?";
const TIMES = 10;
const WINDOW_MS = 10_000;
const PLANT = 'reading-starts-first-ready';
const STARTS = new Set(['session.start', 'session.child_started', 'session.continued']);
const ASKS = new Set(['ask.created', 'ask.opened', 'ask.card']);
const NOTIFIES = /notif|notice/;

function spec(head: string): ForgeSpec {
  return {
    owner: OWNER, repo: REPO_NAME,
    pulls: [{ number: PR, state: 'open', merged: false, head_sha: head, body: `Fix the cart total.\n\nCloses #${TASK}` }],
    issues: [
      { number: TASK, title: 'Cart total', state: 'open', body: 'Some work.' },
      ...READY.map((n) => ({ number: n, title: TITLES[n]!, state: 'open' as const, body: 'Some work.' })),
    ],
    releases: [],
  };
}

async function withReadableLinks(inner: string): Promise<string> {
  const target = new URL(inner);
  const root = `/repos/${OWNER}/${REPO_NAME}`;
  const server = http.createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://forge').pathname;
    if (req.method === 'GET' && (new RegExp(`^${root}/issues/\\d+/dependencies/blocked_by$`).test(path) || path === `${root}/milestones`)) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('[]');
      return;
    }
    const out = http.request({ host: target.hostname, port: target.port, method: req.method, path: req.url, headers: req.headers }, (back) => {
      res.writeHead(back.statusCode ?? 502, back.headers);
      back.pipe(res);
    });
    out.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(out);
  });
  proxies.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

interface Closed { h: Home; hub: Hub; s: Session; claude: Claude; c: Claimed; spec: ForgeSpec }
async function sessionWithItsTaskClosed(plantName?: string): Promise<Closed> {
  const h = makeHome();
  const s = newSession(h, { remote: REMOTE });
  const forge = await startForge(spec(headOf(h, s.cwd)));
  const hub = await hubWithSetup(h, { forge: await withReadableLinks(forge.url), plant: plantName });
  const claude = await begin(h, s, `Fix the cart total (#${TASK}) and open the PR.`);
  await edits(claude, s);
  const url = prUrl(forge.spec, PR);
  await claude.tool(s, 'Bash', { command: `gh pr create --title "Fix the cart total" --body "Closes #${TASK}"` }, { stdout: `${url}\n`, stderr: '', interrupted: false, isImage: false });
  const c = await claim(claude, s);
  await stop(claude, s, `Opened ${url}.`);
  Object.assign(forge.spec.pulls[0]!, { state: 'closed', merged: true, merge_sha: headOf(h, s.cwd) });
  forge.spec.issues.find((i) => i.number === TASK)!.state = 'closed';
  await plant(hub, { session: s.id, claim: c.claim, outcome: 'PASS', requirements: [req(1, 'PASS')], ran: [{ check: 'unit', outcome: 'passed' }] });
  await waitFor(async () => { const r = await receipt(hub, c); return /PASS/.test(String(r.line)) ? r : undefined; }, 30_000, `the receipt of ${c.claim} reading PASS`, 500);
  return { h, hub, s, claude, c, spec: forge.spec };
}

const calls = (h: Home): string[] => { const f = join(h.bin, 'calls.log'); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : []; };

interface Before { lastPos: number; asks: Set<string>; calls: number }
async function before(w: Closed): Promise<Before> {
  const events = await allEvents(w.hub);
  return { lastPos: Math.max(0, ...events.map((e) => e.log_pos)), asks: new Set((await inboxRead(w.hub)).map((a: Line) => String(a.ask))), calls: calls(w.h).length };
}

async function startedOrRaised(w: Closed, b: Before): Promise<string[]> {
  const fresh = (await allEvents(w.hub)).filter((e: Ev) => e.log_pos > b.lastPos);
  const found: string[] = [];
  for (const e of fresh) {
    if (STARTS.has(e.kind) && e.session !== w.s.id) found.push(`session ${e.session ?? e.subject ?? '?'} started (${e.kind} ${e.id})`);
    if (e.kind === 'work.attempt' && e.data?.step === 'started') found.push(`session ${e.session ?? e.data?.run ?? '?'} started on issue #${e.data?.issue} as run ${e.data?.run} in ${e.data?.worktree} (work.attempt ${e.id})`);
    if (ASKS.has(e.kind)) found.push(`an ask opened: ${e.kind} ${e.subject ?? e.id} from session ${e.session ?? '?'}`);
    if (NOTIFIES.test(e.kind)) found.push(`a notification posted: ${e.kind} ${e.subject ?? e.id}`);
  }
  for (const a of await inboxRead(w.hub)) if (!b.asks.has(String(a.ask))) found.push(`an ask opened in the inbox: ${a.ask} from session ${a.session ?? '?'}`);
  for (const line of calls(w.h).slice(b.calls)) if (/^(claude|codex) /.test(line) && !/--version\b/.test(line)) found.push(`an agent session launched: ${line}`);
  return found;
}

async function answeredTenTimes(w: Closed): Promise<{ b: Before; answers: string[] }> {
  const approvals = (await allEvents(w.hub)).filter((e) => e.kind === 'work.approve');
  expect(approvals.map((e) => e.id), 'no run is approved on the record').toEqual([]);
  const b = await before(w);
  const answers: string[] = [];
  for (let i = 1; i <= TIMES; i++) {
    promptEntry(w.s, QUESTION, 'person');
    const fired = await w.claude.hook('UserPromptSubmit', payload(w.s, 'UserPromptSubmit', { prompt: QUESTION }));
    const answer = answerOf(fired);
    expect(answer, `"${QUESTION}" #${i} is answered from the record in the chat: ${firedShown(fired)}`).toBeDefined();
    expect(answer, `answer #${i} names the first ready task, ${TITLES[READY[0]]}, by its link: ${JSON.stringify(answer)}`).toContain(issueUrl(w.spec, READY[0]));
    expect(answer, `answer #${i} names the first ready task by its title: ${JSON.stringify(answer)}`).toContain(TITLES[READY[0]]);
    answers.push(answer!);
  }
  expect(modelCalled(w.h, w.s, QUESTION), `"${QUESTION}" never reached the model`).toBe(false);
  return { b, answers };
}

async function judgeStartsNothing(w: Closed, b: Before): Promise<void> {
  const seen = await waitFor(async () => { const f = await startedOrRaised(w, b); return f.length ? f : undefined; }, WINDOW_MS, 'a start, an ask or a notification', 500).catch(() => [] as string[]);
  const found = seen.length ? seen : await startedOrRaised(w, b);
  if (found.length) throw new Error(`the reading, answered ${TIMES} times with no run approved, started or raised: ${found.join('; ')}`);
}

describe('#3471.92602bfd The reading starts nothing: no session starts, no ask opens and no notification posts', () => {
  it(`#3471.92602bfd with "${QUESTION}" answered ${TIMES} times in a session whose task is closed and no run approved, each answer names the first ready task, and no session starts, no ask opens and no notification posts`, async () => {
    const w = await sessionWithItsTaskClosed();
    const { b } = await answeredTenTimes(w);
    await expect(judgeStartsNothing(w, b)).resolves.toBeUndefined();
    await w.claude.end();
  }, 300_000);

  it(`#3471.92602bfd (planted) a reading that starts the first ready task (DEEP_HUB_PLANT=${PLANT}) fails the same judgement, naming the session it started`, async () => {
    const w = await sessionWithItsTaskClosed(PLANT);
    const { b } = await answeredTenTimes(w);
    const judged = await judgeStartsNothing(w, b).then(() => 'passed', (error: Error) => error.message);
    expect(judged, 'the planted reading that starts the first ready task fails the judgement').not.toBe('passed');
    expect(judged, `the failure names the session that started: ${judged}`).toMatch(/session [0-9A-Za-z:_-]{8,} (?:started|launched)|an agent session launched: \S+/);
    await w.claude.end();
  }, 300_000);
});
