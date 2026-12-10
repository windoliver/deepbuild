import { createHash } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const DAY = 86_400_000;
export const EVENTS = 100_000;
export const CLAIMS = 5_000;
export const ASKS = 2_000;
export const SESSIONS = 200;
export const LIVE = 10;
const CLAIMS_EACH = CLAIMS / SESSIONS;
const ASKS_EACH = ASKS / SESSIONS;

const BUILT = ['packages/cli/dist/main.js', 'packages/hub/dist/index.js', 'packages/record/dist/index.js', 'packages/asks/dist/index.js', 'packages/contracts/dist/index.js'];
export function unbuilt() {
  const missing = BUILT.filter((file) => !existsSync(join(REPO, file)));
  if (missing.length) return `BLOCKED: this checkout is not built (${missing.join(', ')} missing); run npm ci && npm run build --workspaces --if-present`;
  if (!['release', 'debug'].some((profile) => existsSync(join(REPO, 'target', profile, 'deep-hook')))) return 'BLOCKED: no deep-hook is built under target/, and the hub does not start without one; run cargo build --locked -p deep-hook';
  return null;
}

const fromRepo = createRequire(join(REPO, 'package.json'));
const entry = (name) => import(pathToFileURL(fromRepo.resolve(name)).href);

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function countedUlid(at, n) {
  let text = '';
  let value = (BigInt(at) << 80n) | BigInt(n);
  for (let i = 0; i < 26; i++) {
    text = CROCKFORD[Number(value & 31n)] + text;
    value >>= 5n;
  }
  return text;
}
const sha = (text) => createHash('sha256').update(text).digest('hex');
const sha1 = (text) => createHash('sha1').update(text).digest('hex');

export async function seedThirtyDays(ledger, now) {
  const { openRecord } = await entry('@deepbuild/record');
  const { askSources } = await entry('@deepbuild/asks');
  const { catalogue, fixtures } = await entry('@deepbuild/contracts');
  const verdictData = fixtures(catalogue().find((e) => e.kind === 'verdict.made' && e.version === 1).schema)[0].data;
  const taste = askSources().find((row) => row.kind === 'taste').fixture.ask;
  const askVersion = 'may_answer' in taste ? 6 : 5;
  mkdirSync(dirname(ledger), { recursive: true, mode: 0o700 });
  const from = now - 30 * DAY;
  const clock = { now: from };
  const record = await openRecord({ path: ledger, now: () => clock.now });
  let made = 0;
  const id = (at) => countedUlid(at, ++made);
  const you = { actor: 'you', scope: 'you' };
  let pending = [];
  const add = async (writer, session, input) => {
    clock.now = Math.max(clock.now, input.ts);
    pending.push(record.append({ writer, ...you, session, agent: 'claude-code' }, input).catch((error) => {
      throw Error(`BLOCKED: the record refused the fixture's ${input.kind}@${input.v}: ${error.message}`);
    }));
    if (pending.length >= 1000) {
      await Promise.all(pending);
      pending = [];
    }
  };
  const fixedEach = 1 + CLAIMS_EACH * 2 + ASKS_EACH * 2 + 1;
  const fixed = SESSIONS * fixedEach - LIVE * 2;
  const toolsTotal = EVENTS - fixed;
  const span = Math.floor((30 * DAY - 60_000) / SESSIONS);
  const open = [];
  const claims = [];
  for (let s = 0; s < SESSIONS; s++) {
    const live = s >= SESSIONS - LIVE;
    const tools = s === SESSIONS - 1 ? toolsTotal - Math.floor(toolsTotal / SESSIONS) * (SESSIONS - 1) : Math.floor(toolsTotal / SESSIONS);
    const step = Math.max(1, Math.floor(span / (fixedEach + tools + 2)));
    let at = from + s * span;
    const session = id(at);
    await add('hook', session, { v: 1, id: id(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: `/work/shop-${s % 5}`, branch: 'main', thread: session } });
    for (let k = 0; k < tools; k++) {
      at += step;
      await add('hook', session, { v: 1, id: id(at), kind: k % 2 ? 'tool.after' : 'tool.before', ts: at, data: { kind: 'shell', paths: [], command: `npm test -- part-${k >> 1}` } });
    }
    for (let c = 0; c < CLAIMS_EACH; c++) {
      at += step;
      const claim = id(at);
      const commit = sha1(`commit ${s} ${c}`);
      await add(`mcp:${session}`, session, { v: 1, id: claim, kind: 'claim.made', ts: at, data: { task_ref: `task:${id(at)}`, attempt: 1, commit, scope: 'session' } });
      at += step;
      const verdict = id(at);
      await add('core', session, { v: 1, id: verdict, kind: 'verdict.made', ts: at, subject: `claim:${claim}`, data: { ...structuredClone(verdictData), verdict: `verdict:${verdict}`, claim: `claim:${claim}`, commit } });
      claims.push(`claim:${claim}`);
    }
    for (let a = 0; a < ASKS_EACH; a++) {
      at += step;
      const ask = id(at);
      const stays = live && a === ASKS_EACH - 1;
      const { deadline: _deadline, default: _default, ...data } = structuredClone(taste);
      await add('core', session, { v: askVersion, id: ask, kind: 'ask.created', ts: at, data: { ...data, question: `Which header for screen ${s}-${a}?`, key: sha(`taste ${s} ${a}`), deadline: stays ? now + 30 * DAY : at + 3 * DAY, default: taste.recommended } });
      if (stays) open.push(`ask:${ask}`);
      else await add('core', session, { v: 1, id: id(at + 1), kind: 'ask.answered', ts: at + 1, subject: `ask:${ask}`, data: { answer: taste.recommended, plan_hash: null, decision: 'none' } });
      at += 1;
    }
    if (!live) await add('hook', session, { v: 1, id: id(at + step), kind: 'session.end', ts: at + step, data: { reason: 'other' } });
  }
  await Promise.all(pending);
  const count = async (sql) => Number((await record.raw(sql))[0].n);
  const seeded = {
    events: await count('SELECT count(*) AS n FROM events'),
    claims: await count('SELECT count(*) AS n FROM claims'),
    verdicts: await count('SELECT count(*) AS n FROM verdicts'),
    asks: await count('SELECT count(*) AS n FROM asks'),
    open: await count("SELECT count(*) AS n FROM asks WHERE status IN ('open', 'later')"),
  };
  await record.close();
  const wanted = { events: EVENTS, claims: CLAIMS, verdicts: CLAIMS, asks: ASKS, open: LIVE };
  if (JSON.stringify(seeded) !== JSON.stringify(wanted)) throw Error(`BLOCKED: the 30-day record did not read as seeded: ${JSON.stringify(seeded)}, for ${JSON.stringify(wanted)}`);
  return { ...seeded, ask: open[0], claim: claims.at(-1) };
}
