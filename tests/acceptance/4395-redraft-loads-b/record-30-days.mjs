import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { askSources } from '@deepbuild/asks';
import { rootOf } from '@deepbuild/hub/paths';
import { openRecord } from '@deepbuild/record';

export const EVENTS = 100_000;
export const CLAIMS = 5_000;
export const ASKS = 2_000;
const DAYS = 30;
const SESSIONS = 200;
const DAY = 86_400_000;
const CLI = fileURLToPath(new URL('../../../packages/cli/dist/main.js', import.meta.url));
const TRACER = new URL('./trace-statements.mjs', import.meta.url).href;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const fixtureData = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../packages/contracts/fixtures/${name}/01.json`, import.meta.url)), 'utf8')).data;
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function ulidMaker() {
  let counter = 0n;
  return (ms) => {
    let id = '';
    let value = (BigInt(ms) << 80n) | counter++;
    for (let i = 0; i < 26; i++) { id = CROCKFORD[Number(value & 31n)] + id; value >>= 5n; }
    return id;
  };
}

export function makeHome() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4395-')));
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  return { home, root: rootOf(join(home, '.deepbuild')), remove: () => rmSync(home, { recursive: true, force: true }) };
}

export async function seedThirtyDays(root) {
  const end = Date.now() - 60_000;
  const ulidAt = ulidMaker();
  const taste = askSources().find((row) => row.kind === 'taste').fixture.ask;
  const claimData = fixtureData('claim.made@3');
  const verdictData = fixtureData('verdict.made@3');
  const record = await openRecord({ path: root.ledger, now: () => end });
  const first = [];
  const second = [];
  const openAsks = [];
  let written = 0;
  const as = (writer, session) => ({ writer, actor: 'you', scope: 'you', session });
  const append = (phase, connection, input) => { written++; phase.push(record.append(connection, input)); };
  const claimsEach = CLAIMS / SESSIONS;
  const asksEach = ASKS / SESSIONS;
  const perDay = SESSIONS / DAYS;
  const plan = [];
  for (let s = 0; s < SESSIONS; s++) {
    const day = Math.min(DAYS - 1, Math.floor(s / perDay));
    const session = `M${s}`;
    const at = end - (DAYS - day) * DAY + (s % 7) * 3_600_000;
    plan.push({ s, day, session, at });
    append(first, as('hook', session), { v: 1, id: ulidAt(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: `/work/w${s % 12}`, branch: 'main', thread: session } });
    for (let c = 0; c < claimsEach; c++) {
      const claimAt = at + 60_000 + c * 60_000;
      const claim = ulidAt(claimAt);
      const task = ulidAt(claimAt);
      append(first, as('core', session), { v: 3, id: claim, kind: 'claim.made', ts: claimAt, data: { ...structuredClone(claimData), task_ref: `task:${task}`, attempt: 1, commit: sha256(`${session}:${c}`).slice(0, 40) } });
      second.push(() => {
        const verdict = ulidAt(claimAt + 30_000);
        append(second, as('core', session), { v: 3, id: verdict, kind: 'verdict.made', ts: claimAt + 30_000, data: { ...structuredClone(verdictData), outcome: c % 3 ? 'PASS' : 'FAIL', verdict: `verdict:${verdict}`, claim: `claim:${claim}`, commit: sha256(`${session}:${c}`).slice(0, 40) } });
      });
    }
    for (let n = 0; n < asksEach; n++) {
      const askAt = at + 120_000 + n * 1_000;
      const ask = ulidAt(askAt);
      const data = { ...structuredClone(taste), question: `Which header for ${session} screen ${n}?`, key: sha256(`${session}:ask:${n}`), pinned_to: { kind: 'evidence', ref: sha256(`${session} screen ${n}`) }, deadline: askAt + (day === DAYS - 1 ? 3 * DAY : DAY) };
      append(first, as('core', session), { v: 6, id: ask, kind: 'ask.created', ts: askAt, data });
      if (day === DAYS - 1) openAsks.push(`ask:${ask}`);
      else second.push(() => append(second, as('core', session), { v: 1, id: ulidAt(askAt + DAY), kind: 'ask.defaulted', subject: `ask:${ask}`, ts: askAt + DAY, data: { answer: taste.default, plan_hash: null, decision: 'none' } }));
    }
    if (day !== DAYS - 1) second.push(() => append(second, as('core', session), { v: 2, id: ulidAt(at + 6 * 3_600_000), kind: 'session.attention', subject: `session:${session}`, ts: at + 6 * 3_600_000, data: { state: 'finished' } }));
  }
  const tools = EVENTS - written - second.length;
  for (let t = 0; t < tools; t++) {
    const { session, at } = plan[t % SESSIONS];
    const toolAt = at + 30_000 + Math.floor(t / SESSIONS) * 500;
    append(first, as('hook', session), { v: 1, id: ulidAt(toolAt), kind: 'tool.after', ts: toolAt, data: { kind: 'edit', paths: [`src/f${t % 97}.ts`], command: null } });
  }
  const later = second.splice(0);
  await Promise.all(first);
  for (const write of later) write();
  await Promise.all(second);
  await record.close();
  return { events: written, openAsks };
}

export async function startHub(home, root, statementsLog) {
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && !key.startsWith('CLAUDE') && key !== 'NODE_OPTIONS' && key !== 'NODE_TEST_CONTEXT')), HOME: home, XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C' };
  if (statementsLog) Object.assign(env, { NODE_OPTIONS: `--import=${TRACER}`, STATEMENTS_LOG: statementsLog });
  const hub = spawn(process.execPath, [CLI, 'hub', 'run'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = new Promise((resolve) => hub.once('exit', resolve));
  await new Promise((resolve, reject) => {
    hub.stdout.once('data', resolve);
    hub.once('exit', (code) => reject(Error(`the hub exited with ${code} before it started`)));
  });
  hub.stdout.resume();
  const stop = async () => {
    if (hub.exitCode === null && hub.signalCode === null) hub.kill('SIGTERM');
    await exited;
  };
  return { stop, token: readFileSync(root.token, 'utf8').trim() };
}

export function connectCli(root, token) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(root.socket);
    const waiting = new Map();
    let buffer = '';
    let stage = 'hello';
    let next = 1;
    socket.setEncoding('utf8');
    socket.on('error', reject);
    const call = (method, params = {}) => new Promise((done, fail) => {
      const id = next++;
      waiting.set(id, { done, fail, method });
      socket.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    });
    socket.on('data', (chunk) => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = JSON.parse(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (stage === 'hello') {
          stage = 'role';
          socket.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (stage === 'role' && line.role !== undefined) {
          stage = 'open';
          resolve({ call, close: () => socket.destroy() });
        } else if (waiting.has(line.id)) {
          const { done, fail, method } = waiting.get(line.id);
          waiting.delete(line.id);
          if (line.error) fail(Error(`${method} refused: ${JSON.stringify(line.error)}`));
          else done(line.result);
        }
      }
    });
  });
}
