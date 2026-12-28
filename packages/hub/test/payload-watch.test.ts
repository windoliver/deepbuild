import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '@deepbuild/record';
import { client, hookLine, rows, send, session, withHub } from './hub.js';

const COVERED = (JSON.parse(readFileSync(new URL('../../../adapters/claude-code.facts.json', import.meta.url), 'utf8')) as { versions: string[] }).versions.at(-1)!;
const until = async (probe: () => boolean): Promise<boolean> => {
  for (const end = Date.now() + 10_000; Date.now() < end && !probe(); await new Promise((r) => setTimeout(r, 100))); // deadline: paces a poll the 10 s bound ends
  return probe();
};
interface Watched { cause: string; on: number; version: string | null; field: string | null }
interface Flag { code: string; text: string; fix?: string }

describe('a Claude Code session on a covered version whose PreToolUse comes with tool_input renamed', () => {
  it('records holds.watch with the payload cause, and its row reads watch-only naming the field, the version and the fix', async () => {
    await withHub(async (root, home) => {
      const id = 'p47-payload-watch';
      const s = session(home, id);
      appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', version: COVERED, sessionId: id, uuid: ulid(Date.now()), timestamp: new Date().toISOString(), message: { role: 'user', content: 'Run it.' } })}\n`);
      const socket = join(root, 'hub.sock');
      let n = 0;
      const hook = (event: string, extra: Record<string, unknown>) => hookLine(ulid(Date.now() + ++n), event, s.payload(event, extra));
      await send(socket, hook('SessionStart', { source: 'startup' }));
      await send(socket, hook('UserPromptSubmit', { prompt: 'Run it.' }));
      await send(socket, hook('PreToolUse', { tool_name: 'Bash', tool_args: { command: 'ls' }, tool_use_id: 'toolu_p47watch' }));
      const watches = () => rows<Watched>(root, "SELECT json_extract(data, '$.cause') AS cause, json_extract(data, '$.on') AS [on], json_extract(data, '$.version') AS version, json_extract(data, '$.field') AS field FROM events WHERE kind = 'holds.watch' AND session_id = ? ORDER BY log_pos", id);
      await until(() => watches().length > 0);
      expect(watches(), 'one holds.watch with the payload cause, naming the version and the field').toEqual([{ cause: 'payload', on: 1, version: COVERED, field: 'tool_input' }]);
      const call = await client(socket, readFileSync(join(root, 'control.token'), 'utf8').trim());
      const listed = (await call('rows.read', {})).rows as { session: string; flag?: Flag }[];
      const flag = listed.find((r) => r.session === id)?.flag;
      expect(flag?.code, `the row's flag: ${JSON.stringify(flag)}`).toBe('watch-only');
      expect(flag?.text, 'the row says why: the field and the version').toMatch(new RegExp(`tool_input.*${COVERED.replaceAll('.', '\\.')}|${COVERED.replaceAll('.', '\\.')}.*tool_input`));
      expect(flag?.fix, 'the row says the fix').toMatch(/Update DeepBuild/);
    });
  }, 120_000); // deadline: one hub's start, three hooks and a rows read; turns a hang into a failure

  it('judges a 2.1.304 SubagentStop by 2.1.304\'s own facts, which require last_assistant_message where the newest version\'s do not', async () => {
    await withHub(async (root, home) => {
      const id = 'p47-older-facts';
      const version = '2.1.304';
      const s = session(home, id);
      appendFileSync(s.transcript, `${JSON.stringify({ type: 'user', version, sessionId: id, uuid: ulid(Date.now()), timestamp: new Date().toISOString(), message: { role: 'user', content: 'Run it.' } })}\n`);
      const socket = join(root, 'hub.sock');
      let n = 0;
      const hook = (event: string, extra: Record<string, unknown>) => hookLine(ulid(Date.now() + ++n), event, s.payload(event, extra));
      await send(socket, hook('SessionStart', { source: 'startup' }));
      await send(socket, hook('UserPromptSubmit', { prompt: 'Run it.' }));
      await send(socket, hook('SubagentStop', { stop_hook_active: false, agent_id: 'a47older', agent_type: 'general-purpose', agent_transcript_path: join(home, 'agent-a47older.jsonl') }));
      const watches = () => rows<Watched>(root, "SELECT json_extract(data, '$.cause') AS cause, json_extract(data, '$.on') AS [on], json_extract(data, '$.version') AS version, json_extract(data, '$.field') AS field FROM events WHERE kind = 'holds.watch' AND session_id = ? ORDER BY log_pos", id);
      await until(() => watches().length > 0);
      expect(watches(), `the SubagentStop that lacks last_assistant_message, which ${version}'s facts require, turns the payload cause on under ${version}`).toEqual([{ cause: 'payload', on: 1, version, field: 'last_assistant_message' }]);
      const named = rows<{ r: string }>(root, "SELECT json_extract(data, '$.reading') AS r FROM events WHERE kind = 'session.reading' AND session_id = ?", id).map((x) => x.r).filter((r) => /(^|[^\w.])last_assistant_message([^\w.]|$)/.test(r));
      expect(named.some((r) => r.includes(version)), `a reading names last_assistant_message and ${version}: ${JSON.stringify(named)}`).toBe(true);
    });
  }, 120_000); // deadline: one hub's start and three hooks; turns a hang into a failure
});
