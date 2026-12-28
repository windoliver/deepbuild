import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { asApp, CLI, copyHome, eventsSince, frameOrDeadline, logEnd, plant, removeHome, ROOT, seedThirtyDayHome, startHub, unbuiltReason } from './idle-hub.mjs';

const OFF_MS = 1000;
const DEFAULT_MS = 1000;
const ASK_LEAD_MS = 60_000;
const WAIT_MS = 15_000;
const SESSION = '6f1c2b9e-1111-4222-8333-999999999999';
let seed;
const blocked = unbuiltReason();

before(async () => { if (!blocked) seed = await seedThirtyDayHome(); });
after(() => { if (seed) removeHome(seed); });

async function raiseAskWithDefault(home) {
  const { openRecord } = await import(join(ROOT, 'packages/record/dist/index.js'));
  const { askSources } = await import(join(ROOT, 'packages/asks/dist/index.js'));
  const taste = askSources().find((row) => row.kind === 'taste');
  const version = 'may_answer' in taste.fixture.ask ? 6 : 5;
  const at = Date.now();
  const deadline = at + ASK_LEAD_MS;
  const id = `01K${String(at).padStart(13, '0')}AC6ASK0001`.slice(0, 26);
  const question = 'Which header for the idle screen?';
  const { deadline: _d, default: _f, ...fixture } = structuredClone(taste.fixture.ask);
  const record = await openRecord({ path: join(home, '.deepbuild', 'ledger.db'), now: () => Date.now() });
  const core = { writer: 'core', actor: 'you', scope: 'you', session: SESSION, agent: 'claude-code' };
  await record.append({ ...core, writer: 'hook' }, { v: 1, id: `01K${String(at - 1).padStart(13, '0')}AC6START01`.slice(0, 26), kind: 'session.start', ts: at - 1, data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: SESSION } });
  await record.append(core, { v: version, id, kind: 'ask.created', ts: at, data: { ...fixture, question, key: createHash('sha256').update('taste:ac6').digest('hex'), deadline, default: taste.fixture.ask.recommended } });
  await record.close();
  return { id, question, deadline };
}

async function seenTimes(imports, stopTimers) {
  const home = copyHome(seed);
  const ask = await raiseAskWithDefault(home);
  const running = await startHub(home, imports);
  const app = await asApp(home, running.socket);
  const failures = [];
  try {
    if (stopTimers) running.hub.kill('SIGUSR2');
    const from = await logEnd(app);
    await app.call('stream.subscribe', { after: from });
    const namesAsk = (e) => e.subject === ask.id || e.data?.ask === ask.id || String(e.subject ?? '').includes(ask.id);
    const defaultSeen = frameOrDeadline(app, (e) => e.kind === 'ask.defaulted' && namesAsk(e), ask.deadline + WAIT_MS - Date.now());
    const off = spawnSync(process.execPath, [CLI, 'off'], { cwd: join(home, 'work'), env: { ...process.env, HOME: home, NODE_OPTIONS: '' }, encoding: 'utf8', timeout: 60_000 });
    const written = statSync(join(home, '.deepbuild', 'gates.json')).mtimeMs;
    const isOff = (e) => e.kind === 'holds.watch' && e.data?.cause === 'off' && e.data?.on === true;
    await frameOrDeadline(app, isOff, WAIT_MS);
    const watch = (await eventsSince(app, from, ['holds.watch'])).find(isOff);
    if (off.status !== 0) failures.push(`deep off exited ${off.status}: ${off.stderr}`);
    else if (!watch) failures.push(`deep off: not seen within ${WAIT_MS / 1000} s of gates.json being written`);
    else if (watch.ts - written > OFF_MS) failures.push(`deep off: seen ${Math.round(watch.ts - written)} ms after gates.json was written, over ${OFF_MS} ms`);
    await defaultSeen;
    const taken = (await eventsSince(app, 0, ['ask.defaulted'])).find(namesAsk);
    if (!taken) failures.push(`the ask ${ask.id} ("${ask.question}") never took its default: no ask.defaulted ${WAIT_MS / 1000} s after its deadline`);
    else if (taken.ts - ask.deadline > DEFAULT_MS) failures.push(`the ask ${ask.id} ("${ask.question}") took its default ${Math.round(taken.ts - ask.deadline)} ms after its deadline, over ${DEFAULT_MS} ms`);
    return failures;
  } finally {
    app.close();
    await running.stop();
    removeHome(home);
  }
}

test('an idle hub sees deep off within 1 s and takes an ask default within 1 s of its deadline', { timeout: 300_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  assert.deepEqual(await seenTimes([], false), []);
});

test('a planted hub with its timers stopped fails naming the ask that never took its default', { timeout: 300_000 }, async (t) => {
  if (blocked) return t.skip(blocked);
  const failures = await seenTimes([plant('timers-stopped-on-signal')], true);
  assert.match(failures.join('\n'), /^the ask \S+ \("Which header for the idle screen\?"\) never took its default/m);
});
