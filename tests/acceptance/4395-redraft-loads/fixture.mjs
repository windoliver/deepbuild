import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const DAY = 86_400_000;
export const END = Date.UTC(2026, 9, 1, 0, 0, 0);
export const START = END - 30 * DAY;
export const NOW = END + 3_600_000;
export const SESSIONS = 200;
export const LIVE = 8;
export const PAIRS = 217;
export const CLAIMS = 5_000;
export const VERDICTS = 4_000;
export const ASKS = 2_000;
export const SETTLED = 1_608;
export const EVENTS = 100_000;

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function ulidOf(ms, n) {
  let s = '';
  let value = (BigInt(ms) << 80n) | BigInt(n);
  for (let i = 0; i < 26; i++) {
    s = CROCKFORD[Number(value & 31n)] + s;
    value >>= 5n;
  }
  return s;
}
const shaOf = (text) => createHash('sha256').update(text).digest('hex');
const contract = (name) => JSON.parse(readFileSync(join(REPO, 'packages', 'contracts', 'fixtures', name, '01.json'), 'utf8'));

export function requireBuilt() {
  for (const pkg of ['record', 'contracts', 'hub', 'cli']) {
    const entry = join(REPO, 'packages', pkg, 'dist', pkg === 'cli' ? 'main.js' : 'index.js');
    if (!existsSync(entry)) throw Error(`BLOCKED: no build at packages/${pkg}/dist; run npm ci && npm run build --workspaces first`);
  }
}

function plan() {
  const claimData = contract('claim.made@3').data;
  const verdictData = contract('verdict.made@3').data;
  const askData = contract('ask.created@7').data;
  const settledData = contract('ask.defaulted@1').data;
  const events = [];
  const open = [];
  let n = 0;
  const add = (at, conn, kind, v, data, extra = {}) => {
    const id = ulidOf(at, n++);
    events.push({ conn, input: { v, id, kind, ts: at, ...extra, data } });
    return id;
  };
  const step = Math.floor((30 * DAY - 2 * DAY) / SESSIONS);
  const perSession = (total, s) => Math.floor((total * (s + 1)) / SESSIONS) - Math.floor((total * s) / SESSIONS);
  let settledLeft = SETTLED;
  for (let s = 0; s < SESSIONS; s++) {
    const at0 = START + s * step + 60_000;
    const S = ulidOf(at0, 9_000_000 + s);
    const hook = { writer: 'hook', actor: 'you', scope: 'you', session: S };
    const core = { writer: 'core', actor: 'you', scope: 'you', session: S };
    const mcp = { writer: `mcp:${S}`, actor: 'you', scope: 'you', session: S };
    const seq = (at) => `${BigInt(at) * 1_000_000n + BigInt(n % 1_000_000)}`;
    let at = at0;
    add(at, hook, 'session.start', 4, { agent: 'claude-code', worktree: `/work/shop-${s % 6}`, branch: 'main', thread: S, billing: {}, loads: [] }, { seq: seq(at) });
    at += 1000;
    add(at, hook, 'user.ask', 1, { msg: 1, text: `make change ${s}`, tasks: [], from: 'person' }, { seq: seq(at) });
    const claims = perSession(CLAIMS, s);
    const verdicts = perSession(VERDICTS, s);
    const asks = perSession(ASKS, s);
    const claimIds = [];
    for (let p = 0; p < PAIRS; p++) {
      at += 1000;
      add(at, hook, 'tool.before', 1, { kind: 'shell', paths: [], command: `npm test -- part-${p}` }, { seq: seq(at) });
      at += 500;
      add(at, hook, 'tool.after', 1, { kind: 'shell', paths: [], command: `npm test -- part-${p}` }, { seq: seq(at) });
      if (p < claims) {
        at += 100;
        claimIds.push(add(at, core, 'claim.made', 3, { ...claimData, task_ref: `task:${ulidOf(at0, 8_000_000 + s)}`, attempt: 1, commit: shaOf(`commit-${s}-${p}`).slice(0, 40), hash: shaOf(`claim-${s}-${p}`) }));
      }
      if (p < verdicts) {
        at += 100;
        add(at, core, 'verdict.made', 3, { ...verdictData, verdict: `verdict:${ulidOf(at, 7_000_000 + p)}`, claim: `claim:${claimIds[p]}`, commit: shaOf(`commit-${s}-${p}`).slice(0, 40) });
      }
      if (p < asks) {
        at += 100;
        const ask = add(at, mcp, 'ask.created', 7, { ...askData, key: shaOf(`ask-${s}-${p}`), deadline: NOW + 7 * DAY, unblocks: [`session:${S}`] });
        if (settledLeft > 0 && !(s >= SESSIONS - LIVE && p === 0)) {
          settledLeft--;
          at += 100;
          add(at, { writer: 'core', actor: 'you', scope: 'you' }, 'ask.defaulted', 1, settledData, { subject: `ask:${ask}` });
        } else open.push(ask);
      }
    }
    if (s < SESSIONS - LIVE) {
      at += 1000;
      add(at, hook, 'session.end', 1, { reason: 'other' }, { seq: seq(at) });
    }
  }
  while (settledLeft > 0 && open.length > 1) {
    const ask = open.shift();
    settledLeft--;
    add(END - DAY + settledLeft, { writer: 'core', actor: 'you', scope: 'you' }, 'ask.defaulted', 1, settledData, { subject: `ask:${ask}` });
  }
  return { events: events.sort((a, b) => a.input.ts - b.input.ts), open };
}

export function countsOf(ledger) {
  const Database = createRequire(join(REPO, 'packages', 'record', 'package.json'))('better-sqlite3');
  const db = new Database(ledger, { readonly: true, fileMustExist: true });
  try {
    const count = (table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
    return { events: count('events'), claims: count('claims'), verdicts: count('verdicts'), asks: count('asks'), open: db.prepare("SELECT count(*) AS n FROM asks WHERE status = 'open'").get().n };
  } finally {
    db.close();
  }
}

export async function buildRecord(home) {
  requireBuilt();
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const { events, open } = plan();
  if (events.length !== EVENTS) throw Error(`BLOCKED: the fixture plans ${events.length} events, not ${EVENTS}`);
  const { openRecord } = await import(pathToFileURL(join(REPO, 'packages', 'record', 'dist', 'index.js')).href);
  let clock = START;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => clock });
  try {
    for (let i = 0; i < events.length; i += 500) {
      const batch = events.slice(i, i + 500);
      clock = batch[batch.length - 1].input.ts;
      await Promise.all(batch.map(({ conn, input }) => record.append(conn, input).catch((error) => {
        throw Error(`BLOCKED: the record refused the fixture's ${input.kind}@${input.v}: ${error.message}`);
      })));
    }
  } finally {
    await record.close();
  }
  const counts = countsOf(join(root, 'ledger.db'));
  const wanted = { events: EVENTS, claims: CLAIMS, verdicts: VERDICTS, asks: ASKS, open: ASKS - SETTLED };
  if (JSON.stringify(counts) !== JSON.stringify(wanted)) throw Error(`BLOCKED: the 30-day record holds ${JSON.stringify(counts)}, not ${JSON.stringify(wanted)}`);
  return { home: realpathSync(home), openAsk: open[open.length - 1] };
}
