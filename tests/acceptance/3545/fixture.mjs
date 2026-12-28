import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const DAY = 86_400_000;
export const MONTH = 30 * DAY;
export const END = Date.UTC(2026, 9, 1, 0, 0, 0);
export const NOW = END + 3_600_000;
export const MONTHS = 12;
export const SESSIONS = 168;
export const RESUMED_EVERY = 4;
export const PAIRS = 290;
export const LIVE = 8;
export const KEYED_EVERY = 5;
export const MONTH_EVENTS_TARGET = 100_000;
export const UNCITED_FILES = 12;
export const OLD_FILE_AGE = 40 * DAY;

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulidOf(ms, n) {
  let s = '';
  let value = (BigInt(ms) << 80n) | BigInt(n);
  for (let i = 0; i < 26; i++) {
    s = CROCKFORD[Number(value & 31n)] + s;
    value >>= 5n;
  }
  return s;
}
const shaOf = (text) => createHash('sha256').update(text).digest('hex');
export const fileText = (name) => `reads-3545 evidence ${name}\n`;

const built = (pkg) => pathToFileURL(join(REPO, 'packages', pkg, 'dist', 'index.js')).href;
export function requireBuilt() {
  for (const pkg of ['record', 'evidence', 'contracts', 'hub', 'cli']) {
    const entry = join(REPO, 'packages', pkg, 'dist', pkg === 'cli' ? 'main.js' : 'index.js');
    if (!existsSync(entry)) throw Error(`BLOCKED: no build at packages/${pkg}/dist; run npm run build --workspaces first`);
  }
}

export function monthStart(m) {
  return END - (MONTHS - m) * MONTH;
}

function monthPlan(m) {
  const t0 = monthStart(m);
  const last = m === MONTHS - 1;
  let n = m * 10_000_000;
  const events = [];
  const step = Math.floor((MONTH - 2 * DAY) / SESSIONS);
  const add = (at, conn, kind, v, data, extra = {}) => {
    events.push({ conn, input: { v, id: ulidOf(at, n++), kind, ts: at, ...extra, data } });
  };
  for (let s = 0; s < SESSIONS; s++) {
    const at0 = t0 + s * step + 60_000;
    const S = ulidOf(at0, m * 10_000_000 + 9_000_000 + s);
    const hook = { writer: 'hook', actor: 'you', scope: 'you', session: S };
    const core = { writer: 'core', actor: 'you', scope: 'you', session: S };
    const worktree = `/work/shop-${s % 6}`;
    const billing = s % KEYED_EVERY === 0 ? { ANTHROPIC_API_KEY: true } : {};
    let at = at0;
    const seq = () => `${BigInt(at) * 1_000_000n + BigInt(n % 1_000_000)}`;
    add(at, hook, 'session.start', 4, { agent: 'claude-code', worktree, branch: 'main', thread: S, billing, loads: [] }, { seq: seq() });
    const row = (word, entry) => ({ id: `session:${S}`, listed: true, order: `0|5|shop-${s % 6}|5|${String(at0).padStart(16, '0')}|session:${S}`, address: `session/${S}`, title: `Change ${s} of month ${m}`, project: `shop-${s % 6}`, session: S, agent: 'claude-code', entry, word, why: word === 'finished' ? 'its turn ended' : 'no hook since', waits_on: 'agent', since: at0, actions: [], unread: false });
    add(at + 1, core, 'row.set', 5, row('quiet', 'idle'));
    at += 1000;
    add(at, hook, 'user.ask', 1, { msg: 1, text: `make change ${s} of month ${m}`, tasks: [], from: 'person' }, { seq: seq() });
    for (let p = 0; p < PAIRS; p++) {
      if (s % RESUMED_EVERY === 1 && p === PAIRS >> 1) {
        at += 1000;
        add(at, hook, 'session.start', 4, { agent: 'claude-code', worktree, branch: 'main', thread: S, billing: s % (2 * KEYED_EVERY) === 1 ? { ANTHROPIC_API_KEY: true } : {}, loads: [], parent: 'resume' }, { seq: seq() });
      }
      at += 1000;
      add(at, hook, 'tool.before', 1, { kind: 'shell', paths: [], command: `npm test -- part-${p}` }, { seq: seq() });
      at += 500;
      add(at, hook, 'tool.after', 1, { kind: 'shell', paths: [], command: `npm test -- part-${p}` }, { seq: seq() });
    }
    at += 1000;
    add(at, core, 'session.reading', 3, s % 2 === 0
      ? { reading: 'This session runs copilot through paseo in its mode allow-all, where the agent approves its own calls: no call is checked before it runs, and no guard entry is matched. Its turn\'s end is still checked.', code: 'mode_unchecked' }
      : { reading: `Waiting on its monitor \`npm test\`: each event wakes it, and its stop is judged once the watch ends.`, code: 'monitor_waiting' });
    if (s % 24 === 3) {
      at += 1000;
      add(at, core, 'session.reading', 1, { reading: `works in the folder of DeepBuild's job run:${ulidOf(at, 1)}` });
    }
    if (!(last && s >= SESSIONS - LIVE)) {
      at += 1000;
      add(at, hook, 'session.end', 1, { reason: 'other' });
      at += 1000;
      add(at, core, 'row.set', 5, last ? row('finished', 'idle') : { id: `session:${S}`, listed: false });
      at += 1000;
      add(at, { writer: 'app', actor: 'you', scope: 'you' }, 'transcript.archived', 1, { session: `session:${S}`, evidence: shaOf(fileText(`transcript-${m}-${s}`)) });
    }
  }
  const core = { writer: 'core', actor: 'you', scope: 'you' };
  const archive = { writer: 'ext:deepbuild/archive', actor: 'you', scope: 'you' };
  for (let k = 0; k < 4; k++) {
    const at = t0 + MONTH - DAY + k * 60_000;
    const reading = shaOf(fileText(`reading-${m}-${k}`));
    add(at, core, 'reading.recorded', 1, { reading: `reading:${ulidOf(at, 7)}`, value: 40 + k, unit: 'ms', as_of: at, source: 'perf', n: 5, outside: false }, { evidence: [reading] });
    const log = shaOf(fileText(`ci-${m}-${k}`));
    add(at + 1000, archive, 'ci.archived', 1, { repo: 'octo/shop', run: `${m}${k}0001`, result: 'failure', logs: [{ job: `${k}`, evidence: log }] }, { evidence: [log] });
    const cited = shaOf(fileText(`decision-${m}-${k}`));
    add(at + 2000, core, 'decision.created', 1, { key: shaOf(`key-${m}-${k}`), scope: `repo:${ulidOf(t0, 3)}`, answer: 'merge', ask: `ask:${ulidOf(at, 4)}` }, { evidence: [cited] });
  }
  for (let k = 0; k < 2; k++) {
    const at = t0 + MONTH - DAY + 3_600_000 + k * 60_000;
    const workspace = `Shopreport${m}x${k}`;
    add(at, core, 'workspace.created', 1, { workspace, folder: `/work/workspaces/shop-report-${m}-${k}`, topic: `Shop report ${m} ${k}`, task_ref: null });
    add(at + 1000, core, 'state.read', 1, { workspace, task_ref: `session:${ulidOf(at, 5)}#1`, claim: null, readings: [{ touch: 'sales', source: 'host', digest: shaOf(`digest-${m}-${k}`) }], reads: [{ req: 'R1', check: '.deepbuild/checks/total.sh', touches: ['sales'] }] });
  }
  return events.sort((a, b) => a.input.ts - b.input.ts);
}

export function citedFiles() {
  const m = MONTHS - 1;
  const names = [];
  for (let s = 0; s < SESSIONS - LIVE; s++) names.push(`transcript-${m}-${s}`);
  for (let k = 0; k < 4; k++) names.push(`reading-${m}-${k}`, `ci-${m}-${k}`, `decision-${m}-${k}`);
  return names;
}
export const uncitedFiles = () => Array.from({ length: UNCITED_FILES }, (_, k) => `uncited-${k}`);
export const uncitedShas = () => uncitedFiles().map((name) => shaOf(fileText(name))).sort();

async function fillEvidence(root) {
  const { openEvidenceStore } = await import(built('evidence'));
  const store = await openEvidenceStore({ root: join(root, 'evidence'), now: () => END - OLD_FILE_AGE });
  const writer = store.connect({ role: 'deepbuild', via: 'capture' });
  for (const name of [...citedFiles(), ...uncitedFiles()]) {
    const put = await writer.put({ bytes: new TextEncoder().encode(fileText(name)), kind: 'file', source: `${name}.txt`, redaction: 'complete', license: { name: 'session', allows: [] } });
    if (put.status !== 'stored' || put.evidence.sha256 !== shaOf(fileText(name))) throw Error(`BLOCKED: the evidence store did not keep the fixture file ${name}: ${JSON.stringify(put).slice(0, 300)}`);
  }
}

async function writeRecord(root, months) {
  const { openRecord } = await import(built('record'));
  let clock = monthStart(months[0]);
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => clock });
  let count = 0;
  try {
    for (const m of months) {
      const plan = monthPlan(m);
      for (let i = 0; i < plan.length; i += 500) {
        const batch = plan.slice(i, i + 500);
        clock = batch[batch.length - 1].input.ts;
        await Promise.all(batch.map(({ conn, input }) => record.append(conn, input).catch((error) => {
          throw Error(`BLOCKED: the record refused the fixture's ${input.kind}@${input.v}: ${error.message}`);
        })));
        count += batch.length;
      }
    }
  } finally {
    await record.close();
  }
  return count;
}

export async function buildPair(base) {
  requireBuilt();
  mkdirSync(base, { recursive: true });
  const homes = {};
  const events = {};
  for (const [name, months] of [['newer', [MONTHS - 1]], ['older', Array.from({ length: MONTHS }, (_, m) => m)]]) {
    const home = join(base, name);
    const root = join(home, '.deepbuild');
    rmSync(home, { recursive: true, force: true });
    mkdirSync(root, { recursive: true, mode: 0o700 });
    await fillEvidence(root);
    events[name] = await writeRecord(root, months);
    homes[name] = realpathSync(home);
  }
  return { homes, events };
}

export const monthEvents = () => monthPlan(MONTHS - 1).length;
