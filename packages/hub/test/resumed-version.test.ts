import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, closeSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ulid } from '@deepbuild/record';
import { hookLine, readings, recorded, rows, send, session, withHub } from './hub.js';

const FAKE = `#include <libgen.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
int main(int argc, char **argv) {
  char own[4096], path[4400], buf[256], c;
  strncpy(own, argv[0], sizeof own - 1);
  own[sizeof own - 1] = 0;
  char *dir = dirname(own);
  if (argc > 1 && strcmp(argv[1], "--version") == 0) {
    snprintf(path, sizeof path, "%s/probes", dir);
    FILE *log = fopen(path, "a");
    if (log) { fputs("asked\\n", log); fclose(log); }
    snprintf(path, sizeof path, "%s/answer", dir);
    FILE *in = fopen(path, "r");
    if (!in) return 1;
    size_t n = fread(buf, 1, sizeof buf, in);
    fwrite(buf, 1, n, stdout);
    return 0;
  }
  while (read(0, &c, 1) > 0) {}
  return 0;
}
`;
const CLAUDE_FIRST = '2.1.304';
const CLAUDE_COVERED = '2.1.308';
const CLAUDE_PAST = '2.1.999';
const CODEX_HEAD = '0.160.0';
const CODEX_COVERED = '0.144.0';
const CODEX_PAST = '0.999.0';
const RULES = { v: 1, entries: { 'authority-push': { match: 'effect:push', scope: 'all_repos', mode: 'watch', reason: 'Pushes are yours.', next_step: 'Go on.', fail_closed: false } } };

let built = '';
const started: ChildProcess[] = [];
beforeAll(() => {
  built = mkdtempSync(join(tmpdir(), 'fake-codex-'));
  writeFileSync(join(built, 'fake.c'), FAKE);
  execFileSync('cc', ['-o', join(built, 'codex'), join(built, 'fake.c')]);
});
afterEach(() => {
  for (const child of started.splice(0)) child.kill('SIGKILL');
});
afterAll(() => rmSync(built, { recursive: true, force: true }));

interface Codex { pid: number; dir: string; probes: () => number }
function codexProcess(home: string, answer: string | 'fifo'): Codex {
  const dir = join(home, 'codex-bin');
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(built, 'codex'), join(dir, 'codex'));
  if (answer === 'fifo') execFileSync('mkfifo', [join(dir, 'answer')]);
  else writeFileSync(join(dir, 'answer'), `codex-cli ${answer}\n`);
  const child = spawn(join(dir, 'codex'), [], { stdio: ['pipe', 'ignore', 'ignore'] });
  started.push(child);
  return { pid: child.pid!, dir, probes: () => (existsSync(join(dir, 'probes')) ? readFileSync(join(dir, 'probes'), 'utf8').split('\n').filter(Boolean).length : 0) };
}

async function probeOpens(dir: string): Promise<FileHandle> {
  const fifo = join(dir, 'answer');
  const opened = open(fifo, 'w');
  let timer: NodeJS.Timeout | undefined;
  const never = new Promise<never>((_, reject) => {
    // deadline: a hub that never asks the codex process its version fails here, its answer released, instead of hanging
    timer = setTimeout(() => {
      closeSync(openSync(fifo, constants.O_RDONLY | constants.O_NONBLOCK));
      void opened.then((h) => h.close());
      reject(Error('the hub never asked the codex process its version'));
    }, 20_000);
  });
  try {
    return await Promise.race([opened, never]);
  } finally {
    clearTimeout(timer);
  }
}
async function answer(dir: string, text: string): Promise<void> {
  const handle = await probeOpens(dir);
  await handle.writeFile(text);
  await handle.close();
}

const holdOf = async (socket: string, line: string): Promise<number | null> => (JSON.parse(await send(socket, line)) as { hold_until_ms: number | null }).hold_until_ms;
const payloadOn = (root: string, id: string): boolean => rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS [on] FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos DESC LIMIT 1", id)[0]?.on === 1;
const payloadNewest = (root: string, id: string) => rows<{ version: string | null; field: string | null }>(root, "SELECT json_extract(data, '$.version') AS version, json_extract(data, '$.field') AS field FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos DESC LIMIT 1", id)[0];
const payloadRows = (root: string, id: string): number => rows(root, "SELECT 1 FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload'", id).length;
const drifting = (s: ReturnType<typeof codexSession>, use: string) => s.hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'git push origin main' }, tool_use_id: use }, ['authority-push']);


function claudeSession(home: string, id: string) {
  const s = session(home, id);
  const entry = (version: string) => appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', version, sessionId: id, uuid: ulid(Date.now()), timestamp: new Date().toISOString(), message: { role: 'user', content: 'Go on.' } })}\n`);
  let n = 0;
  const hook = (event: string, extra: Record<string, unknown> = {}, matched: string[] = []) => hookLine(ulid(Date.now() + ++n), event, s.payload(event, extra), { matched });
  const push = () => hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'git push origin main' }, tool_use_id: `push-${++n}` }, ['authority-push']);
  return { entry, hook, push };
}

function codexSession(home: string, id: string, ppid: number) {
  const cwd = join(home, 'work');
  mkdirSync(cwd, { recursive: true });
  mkdirSync(join(home, '.codex', 'sessions'), { recursive: true });
  const transcript = join(home, '.codex', 'sessions', `rollout-${id}.jsonl`);
  writeFileSync(transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type: 'session_meta', payload: { id, cwd, cli_version: CODEX_HEAD, originator: 'codex_cli_rs' } })}\n`);
  let n = 0;
  const payload = (event: string, extra: Record<string, unknown>) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'default', ...(event === 'SessionStart' ? { source: 'resume' } : { turn_id: 'turn-1' }), ...extra });
  const hook = (event: string, extra: Record<string, unknown> = {}, matched: string[] = []) => hookLine(ulid(Date.now() + ++n), event, payload(event, extra), { agent: 'codex', ppid, matched });
  const push = () => hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'git push origin main' }, tool_use_id: `push-${++n}` }, ['authority-push']);
  return { hook, push };
}

async function readingWith(root: string, id: string, text: string): Promise<string[]> {
  for (let n = 1; n <= 8 && !readings(root, id).some((r) => r.includes(text)); n++) await recorded(root, id, 'session.reading', n);
  return readings(root, id).filter((r) => r.includes(text));
}

async function probeEnded(dir: string): Promise<boolean> {
  const running = () => execFileSync('ps', ['-A', '-ww', '-o', 'args='], { encoding: 'utf8' }).split('\n').some((line) => line.trim() === `${join(dir, 'codex')} --version`);
  for (const end = Date.now() + 10_000; Date.now() < end && running(); await new Promise((r) => setTimeout(r, 50))); // deadline: paces a poll the 10 s bound ends
  return !running();
}

async function heldUntilUnheld(socket: string, push: () => string): Promise<number> {
  for (let tries = 1; tries <= 500; tries++) if ((await holdOf(socket, push())) === null) return tries;
  return 0;
}

describe('a Claude Code session resumed onto another version', () => {
  it(`goes watch-only with one reading naming ${CLAUDE_PAST} once its new entries name that version`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const s = claudeSession(home, 'c1519-past');
      s.entry(CLAUDE_FIRST);
      await send(socket, s.hook('SessionStart', { source: 'startup' }));
      expect(await holdOf(socket, s.push()), `on ${CLAUDE_FIRST} a git push is held for the gate`).not.toBeNull();
      await send(socket, s.hook('SessionEnd', { reason: 'other' }));
      await send(socket, s.hook('SessionStart', { source: 'resume' }));
      s.entry(CLAUDE_PAST);
      expect(await holdOf(socket, s.push()), `resumed onto ${CLAUDE_PAST}, which its facts don't cover, the push is watch-only, not held as on ${CLAUDE_FIRST}`).toBeNull();
      await readingWith(root, 'c1519-past', CLAUDE_PAST);
      expect(await holdOf(socket, s.push())).toBeNull();
      expect(await readingWith(root, 'c1519-past', CLAUDE_PAST), `one reading names ${CLAUDE_PAST}`).toHaveLength(1);
    });
  }, 120_000);

  it(`resumed onto ${CLAUDE_COVERED}, which its facts cover, keeps its holds on and raises no reading`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const s = claudeSession(home, 'c1519-covered');
      s.entry(CLAUDE_FIRST);
      await send(socket, s.hook('SessionStart', { source: 'startup' }));
      expect(await holdOf(socket, s.push())).not.toBeNull();
      await send(socket, s.hook('SessionStart', { source: 'resume' }));
      s.entry(CLAUDE_COVERED);
      expect(await holdOf(socket, s.push()), `on ${CLAUDE_COVERED} the push is still held`).not.toBeNull();
      expect(await holdOf(socket, s.push())).not.toBeNull();
      expect(readings(root, 'c1519-covered').filter((r) => /watch-only|not a version/.test(r))).toEqual([]);
    });
  }, 120_000);
});

describe('a Codex rollout whose head names a covered version, its hooks sent by a codex process', () => {
  it(`goes watch-only with one reading when that process answers ${CODEX_PAST}`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, CODEX_PAST);
      const s = codexSession(home, 'x1519-past', codex.pid);
      await send(socket, s.hook('SessionStart'));
      expect(await heldUntilUnheld(socket, s.push), `the process answers ${CODEX_PAST}, which its facts don't cover: a push goes watch-only, though the rollout's head names ${CODEX_HEAD}`).toBeGreaterThan(0);
      await readingWith(root, 'x1519-past', CODEX_PAST);
      expect(await holdOf(socket, s.push())).toBeNull();
      expect(await readingWith(root, 'x1519-past', CODEX_PAST), `one reading names ${CODEX_PAST}`).toHaveLength(1);
    });
  }, 120_000);

  it(`keeps its holds on and raises no reading when that process answers ${CODEX_COVERED}`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const s = codexSession(home, 'x1519-covered', codex.pid);
      await send(socket, s.hook('SessionStart'));
      await answer(codex.dir, `codex-cli ${CODEX_COVERED}\n`);
      expect(codex.probes()).toBe(1);
      for (let i = 0; i < 20; i++) expect(await holdOf(socket, s.push()), `push ${i + 1} on ${CODEX_COVERED} is held`).not.toBeNull();
      expect(readings(root, 'x1519-covered').filter((r) => /watch-only|not a version|not checked/.test(r))).toEqual([]);
    });
  }, 120_000);

  it('asks one Codex process serving ten sessions once', async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const sessions = Array.from({ length: 10 }, (_, i) => codexSession(home, `x1519-ten-${i}`, codex.pid));
      await Promise.all(sessions.map((s) => send(socket, s.hook('SessionStart'))));
      await answer(codex.dir, `codex-cli ${CODEX_PAST}\n`);
      expect(await heldUntilUnheld(socket, sessions[0]!.push)).toBeGreaterThan(0);
      for (const s of sessions) expect(await holdOf(socket, s.push()), 'every session it serves reads the one answer').toBeNull();
      expect(codex.probes(), 'one version probe for the ten sessions').toBe(1);
    });
  }, 120_000);

  it('reads "not checked" when the process never answers, and keeps its holds on with no hook waiting on it', async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const s = codexSession(home, 'x1519-hangs', codex.pid);
      await send(socket, s.hook('SessionStart'));
      const hanging = await probeOpens(codex.dir);
      try {
        expect(codex.probes(), 'the probe is asked, and hangs on the answer this test holds open').toBe(1);
        expect(await holdOf(socket, s.push()), 'while the probe hangs, an unread version is no uncovered one: the push is answered, and held').not.toBeNull();
        expect(await readingWith(root, 'x1519-hangs', 'not checked'), 'past its deadline the version reads not checked').toHaveLength(1);
        expect(await holdOf(socket, s.push()), 'and the push is still held').not.toBeNull();
        expect(codex.probes(), 'asked once').toBe(1);
      } finally {
        await hanging.close();
      }
    });
  }, 120_000);

  it('reads "not checked" with holds on until a payload lacks a field, and a push that lacks tool_input then turns the session watch-only', async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const id = 'x47-unchecked';
      const s = codexSession(home, id, codex.pid);
      await send(socket, s.hook('SessionStart'));
      const hanging = await probeOpens(codex.dir);
      try {
        const unchecked = await readingWith(root, id, 'not checked');
        expect(unchecked, 'past its deadline the version reads not checked').toHaveLength(1);
        expect(unchecked[0], 'the not-checked reading says a payload that lacks a field turns the holds watch-only').toContain("so its holds stay on until a hook's payload lacks a field its rollout's version lists, which turns them watch-only.");
        expect(await holdOf(socket, s.push()), 'a well-formed push is still held').not.toBeNull();
        const drifted = s.hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'git push origin main' }, tool_use_id: 'push-drifted' }, ['authority-push']);
        expect(await holdOf(socket, drifted), 'a push that lacks tool_input in a not-checked process is watch-only').toBeNull();
        const named = await readingWith(root, id, 'tool_input');
        expect(named.some((r) => r.includes(CODEX_HEAD)), `a reading names tool_input and ${CODEX_HEAD}: ${JSON.stringify(readings(root, id))}`).toBe(true);
        expect(await holdOf(socket, s.push()), 'after the drifted push, a well-formed push in the not-checked process is watch-only').toBeNull();
      } finally {
        await hanging.close();
      }
    });
  }, 120_000);

  it(`records a drifted payload sent while the process's version read is pending as drift of ${CODEX_HEAD}: unverified, watch-only, a reading naming tool_input`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const id = 'x47-pending';
      const s = codexSession(home, id, codex.pid);
      await send(socket, s.hook('SessionStart'));
      const pending = await probeOpens(codex.dir);
      const drifted = s.hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'git push origin main' }, tool_use_id: 'push-drifted' }, ['authority-push']);
      try {
        expect(await holdOf(socket, drifted), 'a push whose tool_input is renamed, sent while the version read is pending, is watch-only, not held for the gate').toBeNull();
      } finally {
        await pending.writeFile(`codex-cli ${CODEX_HEAD}\n`);
        await pending.close();
      }
      const named = await readingWith(root, id, 'tool_input');
      expect(named.some((r) => r.includes(CODEX_HEAD)), `a reading names tool_input and ${CODEX_HEAD}: ${JSON.stringify(readings(root, id))}`).toBe(true);
      for (let i = 0; i < 3; i++) expect(await holdOf(socket, s.push()), `well-formed push ${i + 1}, the version read as ${CODEX_HEAD}, is watch-only`).toBeNull();
      await recorded(root, id, 'tool.before', 4);
      expect(rows<{ unverified: number }>(root, "SELECT unverified FROM events WHERE kind = 'tool.before' AND session_id = ? ORDER BY log_pos", id).map((r) => r.unverified), 'every call of the session is recorded unverified').toEqual([1, 1, 1, 1]);
    });
  }, 120_000);

  it('keeps a session watch-only once its own push drifts while the process\'s version read is pending, for a well-formed push before the read returns', async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const s = codexSession(home, 'x47-pending-after', codex.pid);
      await send(socket, s.hook('SessionStart'));
      const pending = await probeOpens(codex.dir);
      try {
        expect(await holdOf(socket, s.hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'git push origin main' }, tool_use_id: 'push-drifted' }, ['authority-push'])), 'a push that lacks tool_input while the read is pending is watch-only').toBeNull();
        expect(await holdOf(socket, s.push()), 'the session\'s next well-formed push, the read still pending, is watch-only').toBeNull();
      } finally {
        await pending.writeFile(`codex-cli ${CODEX_HEAD}\n`);
        await pending.close();
      }
    });
  }, 120_000);

  it(`keeps a session watch-only once its own push drifts while the read is pending, though the process then answers ${CODEX_COVERED}`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const id = 'x47-read-later';
      const s = codexSession(home, id, codex.pid);
      const watches = () => rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS [on] FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos", id).map((r) => r.on);
      await send(socket, s.hook('SessionStart'));
      const pending = await probeOpens(codex.dir);
      try {
        expect(await holdOf(socket, s.hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'git push origin main' }, tool_use_id: 'push-drifted' }, ['authority-push'])), 'a push that lacks tool_input while the read is pending is watch-only').toBeNull();
      } finally {
        await pending.writeFile(`codex-cli ${CODEX_COVERED}\n`);
        await pending.close();
      }
      expect(await probeEnded(codex.dir), `the version probe answers ${CODEX_COVERED} and ends`).toBe(true);
      await recorded(root, id, 'holds.watch', 1);
      expect(await holdOf(socket, s.push()), `the session's next well-formed push, its process read as ${CODEX_COVERED}, is watch-only`).toBeNull();
      await recorded(root, id, 'tool.before', 2);
      expect(watches().at(-1), `its newest payload watch stays on: ${JSON.stringify(watches())}`).toBe(1);
    });
  }, 120_000);

  it(`holds a drifted session's well-formed push again once it starts again on its process's ${CODEX_COVERED}`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const s = codexSession(home, 'x47-start-clears', codex.pid);
      await send(socket, s.hook('SessionStart'));
      const pending = await probeOpens(codex.dir);
      try {
        expect(await holdOf(socket, s.hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'git push origin main' }, tool_use_id: 'push-drifted' }, ['authority-push'])), 'a push that lacks tool_input while the read is pending is watch-only').toBeNull();
        expect(await holdOf(socket, s.push()), 'the session\'s next well-formed push, the read still pending, is watch-only').toBeNull();
      } finally {
        await pending.writeFile(`codex-cli ${CODEX_COVERED}\n`);
        await pending.close();
      }
      expect(await probeEnded(codex.dir), `the version probe answers ${CODEX_COVERED} and ends`).toBe(true);
      await send(socket, s.hook('SessionStart'));
      expect(await holdOf(socket, s.push()), `after the session starts again on ${CODEX_COVERED}, a well-formed push is held again`).not.toBeNull();
      await recorded(root, 'x47-start-clears', 'holds.watch', 2);
      const watches = rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS [on] FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos", 'x47-start-clears').map((r) => r.on);
      expect(watches.at(-1), `its newest payload watch is written off at the start: ${JSON.stringify(watches)}`).toBe(0);
    });
  }, 120_000);

  it('writes a drifted session\'s payload watch off once it starts again in a process whose version is not checked, its well-formed push held', async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const id = 'x47-unchecked-start';
      const s = codexSession(home, id, codex.pid);
      await send(socket, s.hook('SessionStart'));
      const hanging = await probeOpens(codex.dir);
      try {
        expect(await readingWith(root, id, 'not checked'), 'past its deadline the version reads not checked').toHaveLength(1);
        expect(await holdOf(socket, s.hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'git push origin main' }, tool_use_id: 'push-drifted' }, ['authority-push'])), 'a push that lacks tool_input in a not-checked process is watch-only').toBeNull();
        await recorded(root, id, 'holds.watch', 1);
        await send(socket, s.hook('SessionStart'));
        expect(await holdOf(socket, s.push()), 'after the session starts again, a well-formed push is held').not.toBeNull();
        await recorded(root, id, 'holds.watch', 2);
        const watches = rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS [on] FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos", id).map((r) => r.on);
        expect(watches.at(-1), `its newest payload watch is written off: ${JSON.stringify(watches)}`).toBe(0);
      } finally {
        await hanging.close();
      }
    });
  }, 120_000);

  it(`keeps a session watch-only for its pending read once its start was watched through another session's drift on ${CODEX_HEAD}, its row and its holds agreeing`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const other = codexSession(home, 'x47-m1-other', process.pid);
      await send(socket, other.hook('SessionStart'));
      expect(await holdOf(socket, drifting(other, 'push-other')), `another session drifts on ${CODEX_HEAD}`).toBeNull();
      const codex = codexProcess(home, 'fifo');
      const id = 'x47-m1';
      const t = codexSession(home, id, codex.pid);
      await send(socket, t.hook('SessionStart'));
      const pending = await probeOpens(codex.dir);
      try {
        await recorded(root, id, 'holds.watch', 1);
        expect(payloadOn(root, id), `the start, on the ${CODEX_HEAD} another session drifted on, turns its payload watch on`).toBe(true);
        const hold = await holdOf(socket, t.push());
        expect(payloadOn(root, id), `the payload watch reads on while the well-formed push in the pending read is ${hold === null ? 'watch-only' : 'held'}`).toBe(hold === null);
      } finally {
        await pending.writeFile(`codex-cli ${CODEX_HEAD}\n`);
        await pending.close();
      }
    });
  }, 120_000);

  it(`keeps a drifted session watch-only once it resumes into a new process whose read is pending, with one payload row, its row and its holds agreeing`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const id = 'x47-m2';
      const first = codexProcess(home, 'fifo');
      const s = codexSession(home, id, first.pid);
      await send(socket, s.hook('SessionStart'));
      const firstRead = await probeOpens(first.dir);
      const second = codexProcess(join(home, 'second'), 'fifo');
      try {
        expect(await holdOf(socket, drifting(s, 'push-drifted')), 'a push that lacks tool_input while the first process\'s read is pending is watch-only').toBeNull();
        await recorded(root, id, 'holds.watch', 1);
        const resumed = codexSession(home, id, second.pid);
        await send(socket, resumed.hook('SessionStart'));
        const secondRead = await probeOpens(second.dir);
        try {
          const hold = await holdOf(socket, resumed.push());
          expect(payloadRows(root, id), 'the resume writes no second payload row').toBe(1);
          expect(payloadOn(root, id), `the payload watch reads on while the well-formed push after the resume is ${hold === null ? 'watch-only' : 'held'}`).toBe(hold === null);
        } finally {
          await secondRead.writeFile(`codex-cli ${CODEX_HEAD}\n`);
          await secondRead.close();
        }
      } finally {
        await firstRead.writeFile(`codex-cli ${CODEX_HEAD}\n`);
        await firstRead.close();
      }
    });
  }, 120_000);

  it(`keeps a session watch-only for its pending read once its first hook drifted before the hub knew its process, its row and its holds agreeing`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const id = 'x47-m3';
      const s = codexSession(home, id, codex.pid);
      expect(await holdOf(socket, drifting(s, 'push-drifted')), 'a first hook that lacks tool_input, its process not yet known, is watch-only').toBeNull();
      const pending = await probeOpens(codex.dir);
      try {
        await recorded(root, id, 'holds.watch', 1);
        expect(payloadOn(root, id), 'the drifted first hook turns its payload watch on').toBe(true);
        const hold = await holdOf(socket, s.push());
        expect(payloadOn(root, id), `the payload watch reads on while the well-formed push in the pending read is ${hold === null ? 'watch-only' : 'held'}`).toBe(hold === null);
      } finally {
        await pending.writeFile(`codex-cli ${CODEX_HEAD}\n`);
        await pending.close();
      }
    });
  }, 120_000);

  it(`writes a fresh payload watch naming ${CODEX_COVERED} when a session that drifted while its read was pending drifts again once the read answers ${CODEX_COVERED}`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const id = 'x47-second-version';
      const s = codexSession(home, id, codex.pid);
      await send(socket, s.hook('SessionStart'));
      const pending = await probeOpens(codex.dir);
      try {
        expect(await holdOf(socket, drifting(s, 'push-drifted')), 'a push that lacks tool_input while the read is pending is watch-only').toBeNull();
      } finally {
        await pending.writeFile(`codex-cli ${CODEX_COVERED}\n`);
        await pending.close();
      }
      expect(await probeEnded(codex.dir), `the version probe answers ${CODEX_COVERED} and ends`).toBe(true);
      await recorded(root, id, 'holds.watch', 1);
      expect(await holdOf(socket, drifting(s, 'push-again')), `a push that lacks tool_input on ${CODEX_COVERED} is watch-only`).toBeNull();
      expect((await readingWith(root, id, `codex ${CODEX_COVERED}`)).length, `a reading names codex ${CODEX_COVERED}: ${JSON.stringify(readings(root, id))}`).toBeGreaterThan(0);
      await recorded(root, id, 'holds.watch', 2);
      expect(payloadNewest(root, id), `the newest payload watch names ${CODEX_COVERED} and tool_input, as the holds and the reading do`).toEqual({ version: CODEX_COVERED, field: 'tool_input' });
    });
  }, 120_000);

  it(`reads a drifted session's process answering ${CODEX_PAST} as a version past its facts, watch-only, its payload watch still on`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const id = 'x47-drift-past';
      const s = codexSession(home, id, codex.pid);
      await send(socket, s.hook('SessionStart'));
      const pending = await probeOpens(codex.dir);
      try {
        expect(await holdOf(socket, drifting(s, 'push-drifted')), 'a push that lacks tool_input while the read is pending is watch-only').toBeNull();
      } finally {
        await pending.writeFile(`codex-cli ${CODEX_PAST}\n`);
        await pending.close();
      }
      expect(await probeEnded(codex.dir), `the version probe answers ${CODEX_PAST} and ends`).toBe(true);
      await recorded(root, id, 'holds.watch', 1);
      expect(await holdOf(socket, s.push()), `a well-formed push on ${CODEX_PAST} is watch-only`).toBeNull();
      expect(await readingWith(root, id, CODEX_PAST), `one reading names ${CODEX_PAST}, a version past its facts: ${JSON.stringify(readings(root, id))}`).toHaveLength(1);
      expect(payloadOn(root, id), 'its payload watch is still on').toBe(true);
    });
  }, 120_000);

  it(`files only a hook that lacks a field under the rollout's ${CODEX_HEAD} while the process's read of ${CODEX_COVERED} is pending, and holds a well-formed push`, async () => {
    await withHub(async (root, home) => {
      writeFileSync(join(root, 'rules.json'), JSON.stringify(RULES));
      const socket = join(root, 'hub.sock');
      const codex = codexProcess(home, 'fifo');
      const id = 'x47-window';
      const s = codexSession(home, id, codex.pid);
      await send(socket, s.hook('SessionStart'));
      const pending = await probeOpens(codex.dir);
      const watches = () => rows<{ on: number; version: string | null }>(root, "SELECT json_extract(data, '$.on') AS [on], json_extract(data, '$.version') AS version FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos", id);
      try {
        const other = codexSession(home, 'x47-window-other', process.pid);
        await send(socket, other.hook('SessionStart'));
        expect(await holdOf(socket, other.hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'git push origin main' }, tool_use_id: 'push-other' }, ['authority-push'])), `another session drifts on ${CODEX_HEAD} inside the window`).toBeNull();
        expect(await holdOf(socket, s.push()), 'a well-formed push in the window is held for the gate, not watch-only').not.toBeNull();
        await recorded(root, id, 'tool.before', 1);
        expect(watches(), 'the well-formed push writes no payload watch, on or off').toEqual([]);
        expect(await holdOf(socket, s.hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'git push origin main' }, tool_use_id: 'push-drifted' }, ['authority-push'])), 'a push that lacks tool_input in the window is watch-only').toBeNull();
        const named = await readingWith(root, id, 'tool_input');
        expect(named.some((r) => r.includes(CODEX_HEAD)), `its reading names ${CODEX_HEAD}: ${JSON.stringify(readings(root, id))}`).toBe(true);
        await recorded(root, id, 'holds.watch', 1);
        expect(watches(), `its payload watch is filed under ${CODEX_HEAD}`).toEqual([{ on: 1, version: CODEX_HEAD }]);
      } finally {
        await pending.writeFile(`codex-cli ${CODEX_COVERED}\n`);
        await pending.close();
      }
    });
  }, 120_000);
});
