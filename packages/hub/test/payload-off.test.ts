import { appendFileSync, copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '@deepbuild/record';
import { client, hookLine, rows, send, session, withHub } from './hub.js';

const ADAPTERS = new URL('../../../adapters/', import.meta.url);
const FACTS = JSON.parse(readFileSync(new URL('claude-code.facts.json', ADAPTERS), 'utf8')) as { versions: string[]; events: { versions: Record<string, Record<string, { required: Record<string, string>; tools?: Record<string, unknown> }>> } };
const COVERED = FACTS.versions.at(-1)!;
const until = async (probe: () => boolean | Promise<boolean>): Promise<boolean> => {
  for (const end = Date.now() + 10_000; Date.now() < end && !(await probe()); await new Promise((r) => setTimeout(r, 100))); // deadline: paces a poll the 10 s bound ends
  return probe();
};
interface Flag { code: string; text: string; fix?: string }

function factsReadingTheRename(home: string): string {
  const folder = join(home, 'facts-now');
  mkdirSync(folder, { recursive: true });
  for (const file of readdirSync(ADAPTERS).filter((f) => f.endsWith('.facts.json'))) copyFileSync(new URL(file, ADAPTERS), join(folder, file));
  const facts = structuredClone(FACTS);
  for (const pre of Object.values(facts.events.versions).map((v) => v.PreToolUse).filter((p) => p !== undefined)) {
    delete pre.required.tool_input;
    delete pre.tools;
  }
  writeFileSync(join(folder, 'claude-code.facts.json'), JSON.stringify(facts));
  return folder;
}

function claude(home: string, id: string) {
  const s = session(home, id);
  appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', version: COVERED, sessionId: id, uuid: ulid(Date.now()), timestamp: new Date().toISOString(), message: { role: 'user', content: 'Run it.' } })}\n`);
  let n = 0;
  const hook = (event: string, extra: Record<string, unknown> = {}) => hookLine(ulid(Date.now() + ++n), event, s.payload(event, extra));
  return {
    start: () => hook('SessionStart', { source: 'resume' }),
    prompt: () => hook('UserPromptSubmit', { prompt: 'Run it.' }),
    call: () => hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `toolu_${id}_${++n}` }),
    drifted: () => hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'ls' }, tool_use_id: `toolu_${id}_${++n}` }),
    limited: () => hook('StopFailure', { error: 'rate_limit' }),
    elsewhere: () => {
      const transcript = join(home, 'elsewhere', `${id}.jsonl`);
      mkdirSync(join(home, 'elsewhere'), { recursive: true });
      copyFileSync(s.transcript, transcript);
      return hookLine(ulid(Date.now() + ++n), 'PreToolUse', { ...s.payload('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' }, tool_use_id: `toolu_${id}_${++n}` }), transcript_path: transcript });
    },
  };
}

describe('the payload cause of a Claude Code session, once its agent and version verify again', () => {
  it('is written off at the session\'s first verified hook after a restart and after facts that read the payload, and on again while it drifts', async () => {
    await withHub(async (root, home, hub) => {
      const socket = join(root, 'hub.sock');
      const a = claude(home, 'p47-off-a');
      const b = claude(home, 'p47-off-b');
      const c = claude(home, 'p47-off-c');
      const ACCOUNT = '0e0e0e0e-4747-4222-8333-444444444447';
      writeFileSync(join(home, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid: ACCOUNT } }));
      const cli = await client(socket, readFileSync(join(root, 'control.token'), 'utf8').trim());
      await cli('windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: 100, resets_at: Math.floor(Date.now() / 1000) + 3600 } } });
      const note = async (id: string, request: string) => {
        const app = await client(socket, readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim(), 'app');
        return app('session.note', { session: id, text: 'Also fix the footer', request });
      };
      const payloads = (id: string) => rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS [on] FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos", id).map((r) => r.on);
      const flagOf = async (id: string): Promise<Flag | undefined> => {
        const call = await client(socket, readFileSync(join(root, 'control.token'), 'utf8').trim());
        return ((await call('rows.read', {})).rows as { session: string; flag?: Flag }[]).find((r) => r.session === id)?.flag;
      };
      for (const s of [a, b, c]) {
        await send(socket, s.start());
        await send(socket, s.prompt());
        await send(socket, s.drifted());
      }
      await send(socket, c.limited());
      await until(() => ['p47-off-a', 'p47-off-b', 'p47-off-c'].every((id) => payloads(id).length === 1));
      expect([payloads('p47-off-a'), payloads('p47-off-b'), payloads('p47-off-c')], 'each session that sent the rename is watch-only on its payload').toEqual([[1], [1], [1]]);
      expect(await note('p47-off-a', 'note-on'), 'while its payload cause is on, a note waits for its next prompt: nothing wakes it').toHaveProperty('waits', 'next_prompt');
      await until(async () => (await flagOf('p47-off-c'))?.code === 'interrupted');
      expect((await flagOf('p47-off-c'))?.fix, 'stopped at a usage limit while watch-only on its payload, the fix is to prompt it').toMatch(/^Prompt it again at /);

      await hub.restart();
      await send(socket, a.start());
      await send(socket, a.prompt());
      await send(socket, a.call());
      await until(() => payloads('p47-off-a').length === 2);
      expect(payloads('p47-off-a'), `after a restart, the session's first verified hook writes its payload cause off`).toEqual([1, 0]);
      await until(async () => (await flagOf('p47-off-a'))?.code !== 'watch-only');
      expect((await flagOf('p47-off-a'))?.code, 'its row no longer reads watch-only').not.toBe('watch-only');
      expect(await note('p47-off-a', 'note-off'), 'after the off, a note to it at work wakes it').not.toHaveProperty('waits');
      await send(socket, c.start());
      await until(() => payloads('p47-off-c').length === 2);
      expect(payloads('p47-off-c'), 'the limited session\'s first verified hook writes its payload cause off').toEqual([1, 0]);
      await until(async () => /^DeepBuild continues it at /.test((await flagOf('p47-off-c'))?.fix ?? ''));
      expect((await flagOf('p47-off-c'))?.fix, 'after the off, DeepBuild continues it when the limit resets').toMatch(/^DeepBuild continues it at /);

      await send(socket, b.drifted());
      await send(socket, b.call());
      await until(() => rows(root, "SELECT 1 FROM events WHERE kind = 'tool.before' AND session_id = ?", 'p47-off-b').length === 3);
      await until(() => payloads('p47-off-b').length > 1);
      expect(payloads('p47-off-b'), 'a session whose first hook after the restart drifts gets no off').not.toContain(0);

      await send(socket, a.drifted());
      await until(() => payloads('p47-off-a').length === 3);
      expect(payloads('p47-off-a'), 'a drifted hook after the off writes the cause on again').toEqual([1, 0, 1]);
      await until(async () => (await flagOf('p47-off-a'))?.code === 'watch-only');
      expect((await flagOf('p47-off-a'))?.code, 'its row reads watch-only again').toBe('watch-only');

      await hub.restart({ DEEP_HUB_TEST_FACTS: factsReadingTheRename(home) });
      await send(socket, a.drifted());
      await until(() => payloads('p47-off-a').length === 4);
      expect(payloads('p47-off-a'), 'with facts that read the renamed payload, the same payload verifies and writes the cause off').toEqual([1, 0, 1, 0]);
      await until(async () => (await flagOf('p47-off-a'))?.code !== 'watch-only');
      expect((await flagOf('p47-off-a'))?.code, 'its row no longer reads watch-only').not.toBe('watch-only');
    });
  }, 180_000); // deadline: three hub starts and a dozen hooks; turns a hang into a failure

  it('stays on for a session whose first hook, replayed from the spool, drifts, though a clean hook replays after it', async () => {
    await withHub(async (root, home, hub) => {
      const socket = join(root, 'hub.sock');
      const id = 'p47-off-spool';
      const d = claude(home, id);
      const payloads = () => rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS [on] FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos", id).map((r) => r.on);
      await hub.restart({}, () => {
        mkdirSync(join(root, 'spool'), { recursive: true });
        writeFileSync(join(root, 'spool', 'spool.jsonl'), d.drifted() + d.call());
      });
      await until(() => rows(root, "SELECT 1 FROM events WHERE kind = 'tool.before' AND session_id = ?", id).length === 2);
      await send(socket, d.prompt());
      await send(socket, d.drifted());
      await until(() => rows(root, "SELECT 1 FROM events WHERE kind = 'tool.before' AND session_id = ?", id).length === 3);
      expect(payloads().at(-1), `the newest payload watch stays on while the session drifts: ${JSON.stringify(payloads())}`).toBe(1);
      const call = await client(socket, readFileSync(join(root, 'control.token'), 'utf8').trim());
      await until(async () => ((await call('rows.read', {})).rows as { session: string; flag?: Flag }[]).find((r) => r.session === id)?.flag?.code === 'watch-only');
      const flag = ((await call('rows.read', {})).rows as { session: string; flag?: Flag }[]).find((r) => r.session === id)?.flag;
      expect(flag?.code, `its row reads watch-only: ${JSON.stringify(flag)}`).toBe('watch-only');
    });
  }, 120_000); // deadline: two hub starts, a replayed spool and two hooks; turns a hang into a failure

  it('writes no payload watch for a session whose drift, SessionStart and call are replayed from the spool, and its live hooks after them are held', async () => {
    await withHub(async (root, home, hub) => {
      const socket = join(root, 'hub.sock');
      const id = 'p47-off-spool-start';
      const d = claude(home, id);
      const payloads = () => rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS [on] FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos", id).map((r) => r.on);
      await hub.restart({}, () => {
        mkdirSync(join(root, 'spool'), { recursive: true });
        writeFileSync(join(root, 'spool', 'spool.jsonl'), d.drifted() + d.start() + d.call());
      });
      await until(() => rows(root, "SELECT 1 FROM events WHERE kind = 'tool.before' AND session_id = ?", id).length === 2);
      await send(socket, d.prompt());
      await send(socket, d.call());
      await until(() => rows(root, "SELECT 1 FROM events WHERE kind = 'tool.before' AND session_id = ?", id).length === 3);
      await until(() => payloads().length > 1);
      expect(payloads(), 'a SessionStart replayed from the spool opens no way to an off for the live clean call after it').toEqual([]);
    });
  }, 120_000); // deadline: two hub starts, a replayed spool and two hooks; turns a hang into a failure

  it('writes no payload watch from a spooled drift, so the live push held after the replay agrees with its row', async () => {
    await withHub(async (root, home, hub) => {
      const socket = join(root, 'hub.sock');
      const id = 'p47-off-spool-held';
      const d = claude(home, id);
      writeFileSync(join(root, 'rules.json'), JSON.stringify({ v: 1, entries: { 'authority-push': { match: 'effect:push', scope: 'all_repos', mode: 'watch', reason: 'Pushes are yours.', next_step: 'Go on.', fail_closed: false } } }));
      const newest = () => rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS [on] FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos DESC LIMIT 1", id)[0]?.on === 1;
      await hub.restart({}, () => {
        mkdirSync(join(root, 'spool'), { recursive: true });
        writeFileSync(join(root, 'spool', 'spool.jsonl'), d.drifted() + d.call());
      });
      await until(() => rows(root, "SELECT 1 FROM events WHERE kind = 'tool.before' AND session_id = ?", id).length === 2);
      await send(socket, d.prompt());
      const push = hookLine(ulid(Date.now() + 1000), 'PreToolUse', session(home, id).payload('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'git push origin main' }, tool_use_id: `toolu_${id}_push` }), { matched: ['authority-push'] });
      const hold = (JSON.parse(await send(socket, push)) as { hold_until_ms: number | null }).hold_until_ms;
      await until(() => rows(root, "SELECT 1 FROM events WHERE kind = 'tool.before' AND session_id = ?", id).length === 3);
      expect(newest(), `the payload watch reads on while the live push after the replay is ${hold === null ? 'watch-only' : 'held'}`).toBe(hold === null);
    });
  }, 120_000); // deadline: two hub starts, a replayed spool and two hooks; turns a hang into a failure

  it('is not written off by an unverified hook whose payload reads clean, and is by the session\'s next verified one', async () => {
    await withHub(async (root, home, hub) => {
      const socket = join(root, 'hub.sock');
      const id = 'p47-off-unverified';
      const e = claude(home, id);
      const payloads = () => rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS [on] FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos", id).map((r) => r.on);
      const calls = () => rows<{ unverified: number }>(root, "SELECT unverified FROM events WHERE kind = 'tool.before' AND session_id = ? ORDER BY log_pos", id).map((r) => r.unverified);
      await send(socket, e.start());
      await send(socket, e.prompt());
      await send(socket, e.drifted());
      await until(() => payloads().length === 1);
      expect(payloads(), 'the drifted call turns its payload cause on').toEqual([1]);

      await hub.restart();
      await send(socket, e.elsewhere());
      await until(() => calls().length === 2);
      expect(calls().at(-1), 'a call naming a transcript outside the agent\'s own folder is recorded unverified').toBe(1);
      await until(() => payloads().length > 1);
      expect(payloads(), 'an unverified hook writes no off, though its payload reads clean').toEqual([1]);
      await send(socket, e.call());
      await until(() => payloads().length === 2);
      expect(payloads(), 'the session\'s next verified hook writes the off').toEqual([1, 0]);
    });
  }, 120_000); // deadline: two hub starts and five hooks; turns a hang into a failure
});
