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
  };
}

describe('the payload cause of a Claude Code session, once its agent and version verify again', () => {
  it('is written off at the session\'s first verified hook after a restart and after facts that read the payload, and on again while it drifts', async () => {
    await withHub(async (root, home, hub) => {
      const socket = join(root, 'hub.sock');
      const a = claude(home, 'p47-off-a');
      const b = claude(home, 'p47-off-b');
      const payloads = (id: string) => rows<{ on: number }>(root, "SELECT json_extract(data, '$.on') AS on FROM events WHERE kind = 'holds.watch' AND session_id = ? AND json_extract(data, '$.cause') = 'payload' ORDER BY log_pos", id).map((r) => r.on);
      const flagOf = async (id: string): Promise<Flag | undefined> => {
        const call = await client(socket, readFileSync(join(root, 'control.token'), 'utf8').trim());
        return ((await call('rows.read', {})).rows as { session: string; flag?: Flag }[]).find((r) => r.session === id)?.flag;
      };
      for (const s of [a, b]) {
        await send(socket, s.start());
        await send(socket, s.prompt());
        await send(socket, s.drifted());
      }
      await until(() => payloads('p47-off-a').length === 1 && payloads('p47-off-b').length === 1);
      expect([payloads('p47-off-a'), payloads('p47-off-b')], 'each session that sent the rename is watch-only on its payload').toEqual([[1], [1]]);

      await hub.restart();
      await send(socket, a.start());
      await send(socket, a.prompt());
      await send(socket, a.call());
      await until(() => payloads('p47-off-a').length === 2);
      expect(payloads('p47-off-a'), `after a restart, the session's first verified hook writes its payload cause off`).toEqual([1, 0]);
      await until(async () => (await flagOf('p47-off-a'))?.code !== 'watch-only');
      expect((await flagOf('p47-off-a'))?.code, 'its row no longer reads watch-only').not.toBe('watch-only');

      await send(socket, b.drifted());
      await send(socket, b.call());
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
});
