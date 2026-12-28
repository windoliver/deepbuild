import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [checkout, json] = process.argv.slice(2);
const { ledger, now, sessions: SESSIONS, claims: CLAIMS, asks: ASKS } = JSON.parse(json);
const from = createRequire(join(checkout, 'package.json'));
const entry = (name) => import(pathToFileURL(from.resolve(name)).href);
const { openRecord } = await entry('@deepbuild/record');
const { askSources } = await entry('@deepbuild/asks');
const { fixtures } = await entry('@deepbuild/contracts');

const DAY = 86_400_000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let made = 0;
function ulid(at) {
  let text = '', value = (BigInt(at) << 80n) | BigInt(++made);
  for (let i = 0; i < 26; i++) { text = CROCKFORD[Number(value & 31n)] + text; value >>= 5n; }
  return text;
}
const sessionId = (n) => `43950000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const you = { actor: 'you', scope: 'you' };
const hooked = (session) => ({ writer: 'hook', ...you, session, agent: 'claude-code' });
const core = (session) => ({ writer: 'core', ...you, ...(session ? { session, agent: 'claude-code' } : {}) });
const agent = (session) => ({ writer: `mcp:${session}`, ...you, session, agent: 'claude-code' });
const taste = askSources().find((row) => row.kind === 'taste');
const ASK_V = 'may_answer' in taste.fixture.ask ? 6 : 5;
const verdictData = fixtures('verdict.made@1')[0].data;
const sha = (text) => createHash('sha1').update(text).digest('hex');

function ask(n, deadline) {
  const { deadline: _deadline, default: _default, ...data } = structuredClone(taste.fixture.ask);
  return { ...data, question: `Which header for screen ${n}?`, key: createHash('sha256').update(`taste:${n}`).digest('hex'), deadline, default: taste.fixture.ask.recommended };
}

const start = now - 30 * DAY, step = Math.floor((30 * DAY - 3_600_000) / SESSIONS);
const clock = { now: start };
mkdirSync(dirname(ledger), { recursive: true, mode: 0o700 });
const record = await openRecord({ path: ledger, now: () => clock.now });
let pending = [];
const add = async (promise) => { pending.push(promise); if (pending.length >= 1000) { await Promise.all(pending); pending = []; } };
const flush = async () => { await Promise.all(pending); pending = []; };

const claimsEach = Math.ceil(CLAIMS / SESSIONS), asksEach = Math.ceil(ASKS / SESSIONS);
const out = { sessions: [], claims: [], asks: [], open: [] };
let claimN = 0, askN = 0;
for (let s = 0; s < SESSIONS; s++) {
  const session = sessionId(s + 1), last = s === SESSIONS - 1;
  let at = start + s * step;
  clock.now = at;
  await record.append(hooked(session), { v: 1, id: ulid(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: '/work/shop', branch: 'main', thread: session } });
  out.sessions.push(session);
  for (let c = 0; c < claimsEach && claimN < CLAIMS; c++, claimN++) {
    const claim = ulid(++at), run = `run:${ulid(at)}`, commit = sha(`commit ${claimN}`);
    await add(record.append(agent(session), { v: 1, id: claim, kind: 'claim.made', ts: at, data: { task_ref: `task:${ulid(at)}`, attempt: 1, commit, scope: 'session' } }));
    await add(record.append(core(session), { v: 1, id: ulid(++at), kind: 'run.started', ts: at, subject: run, data: { run, check: 'unit', claim: `claim:${claim}`, commit } }));
    await add(record.append(core(session), { v: 1, id: ulid(++at), kind: 'run.finished', ts: at, subject: run, data: { run, outcome: 'passed', tests_run: 12, passed: 12, runs: 1, evidence: [], check: 'unit', assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: 'darwin-arm64' } }));
    const verdict = ulid(++at);
    await add(record.append(core(session), { v: 1, id: verdict, kind: 'verdict.made', ts: at, data: { ...structuredClone(verdictData), verdict: `verdict:${verdict}`, claim: `claim:${claim}`, commit } }));
    out.claims.push(`claim:${claim}`);
  }
  for (let a = 0; a < asksEach && askN < ASKS; a++, askN++) {
    const id = ulid(++at), open = last || a === asksEach - 1 && s % 10 === 0;
    await add(record.append(core(session), { v: ASK_V, id, kind: 'ask.created', ts: at, data: ask(askN, open ? now + 7 * DAY : at + DAY) }));
    if (!open) await add(record.append(core(session), { v: 1, id: ulid(++at), kind: a % 2 ? 'ask.answered' : 'ask.defaulted', ts: at, subject: `ask:${id}`, data: { answer: taste.fixture.ask.recommended, plan_hash: null, decision: 'none' } }));
    out.asks.push(`ask:${id}`);
    if (open) out.open.push(`ask:${id}`);
  }
  await flush();
  if (!last) await record.append(hooked(session), { v: 1, id: ulid(++at), kind: 'session.end', ts: at, data: { reason: 'exit' } });
}
await flush();
const count = async (sql) => Number((await record.raw(sql))[0].n);
const counts = {
  events: await count('SELECT count(*) AS n FROM events'),
  sessions: await count('SELECT count(*) AS n FROM sessions'),
  claims: await count('SELECT count(*) AS n FROM claims'),
  runs: await count('SELECT count(*) AS n FROM runs'),
  verdicts: await count('SELECT count(*) AS n FROM verdicts'),
  asks: await count('SELECT count(*) AS n FROM asks'),
  open: await count("SELECT count(*) AS n FROM asks WHERE status IN ('open', 'later')"),
};
await record.close();
console.log(JSON.stringify({ counts, session: out.sessions.at(-1), claim: out.claims.at(-1), ask: out.open.at(-1) }));
