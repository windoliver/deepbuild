import { writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '../../packages/hub/src/wire.js';
import { approveChecks } from '../../packages/hub/test/approve-checks.js';
import { hookLine, recorded, rows, send, session as sessionIn, withHub } from '../../packages/hub/test/hub.js';
import { idleAgent } from '../../packages/hub/test/stand-in.js';

const SESSION = '91fc3212-1111-4222-8333-444455556666';
const MS = 1_000_000n;

type Start = { at: bigint; id: string; source: 'startup' | 'clear' };
type Stopped = { stdout: string; claim: boolean | null; claims: number; lines: string[]; events: unknown[] };

function replyLines(socket: string, line: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    let got = '';
    sock.on('data', (d) => {
      got += d;
      const lines = got.split('\n');
      if (lines.length === 2) sock.write(line);
      if (lines.length > 3) { sock.destroy(); resolve(lines.slice(0, 3)); }
    });
    sock.on('error', reject);
  });
}

async function promptEditThenStart(start: (prompt: bigint) => Start, o: { restartBeforeStart?: boolean; restartBeforeStop?: boolean } = {}): Promise<Stopped> {
  const claude = idleAgent();
  let stopped: Stopped | undefined;
  await withHub(async (root, home, hub) => {
    const { work, transcript, payload } = sessionIn(home, SESSION);
    writeFileSync(join(home, 'confirm'), 'confirmed\n');
    const restart = () => hub.restart({ DEEP_HUB_TEST_CONFIRM: join(home, 'confirm'), GH_TOKEN: '' });
    await restart();
    await approveChecks(root, home, work);
    const prompt = BigInt(Date.now()) * MS;
    const hook = (event: string, extra: Record<string, unknown>, at: bigint, id = ulid(Number(at / MS))) => send(join(root, 'hub.sock'), hookLine(id, event, payload(event, extra), { ppid: claude.pid, seq: String(at) }));
    writeFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: 'p1', sessionId: SESSION, message: { role: 'user', content: 'Fix the header test.' }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`, { flag: 'a' });
    await hook('UserPromptSubmit', { prompt: 'Fix the header test.', prompt_id: 'p1' }, prompt, ulid(Number(prompt / MS), '80'.repeat(10)));
    const edit = { tool_name: 'Edit', tool_input: { file_path: join(work, 'header.test.ts'), old_string: 'a', new_string: 'b' }, tool_use_id: 'toolu_1' };
    await hook('PreToolUse', edit, prompt + 30n * MS);
    await hook('PostToolUse', { ...edit, tool_response: { filePath: join(work, 'header.test.ts') } }, prompt + 60n * MS);
    expect(await recorded(root, SESSION, 'tool.after', 1)).toBe(1);
    if (o.restartBeforeStart) await restart();
    const s = start(prompt);
    await hook('SessionStart', { source: s.source }, s.at, s.id);
    expect(await recorded(root, SESSION, 'session.start', 1), 'the start is in the record after its prompt and the edit').toBe(1);
    if (o.restartBeforeStop) await restart();
    const lines = await replyLines(join(root, 'hub.sock'), hookLine(ulid(Date.now()), 'Stop', payload('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' }), { ppid: claude.pid }));
    expect(await recorded(root, SESSION, 'agent.stop', 1)).toBe(1);
    const [row] = rows<{ claim: number | null }>(root, "SELECT json_extract(data, '$.claim') AS claim FROM events WHERE kind = 'agent.stop' AND session_id = ?", SESSION);
    const events = rows<Record<string, unknown>>(root, "SELECT log_pos, kind, CAST(seq AS TEXT) AS seq, unverified, substr(data, 1, 500) AS data FROM events WHERE session_id = ? ORDER BY log_pos", SESSION).concat(rows<Record<string, unknown>>(root, 'SELECT * FROM sessions WHERE id = ?', SESSION).map((r) => ({ sessions_row: r })));
    stopped = { lines, events, stdout: String((JSON.parse(lines[2] ?? '{}') as { stdout?: string }).stdout ?? ''), claim: row?.claim === null || row?.claim === undefined ? null : Boolean(row.claim), claims: await recorded(root, SESSION, 'claim.made', 1) };
  });
  return stopped!;
}


describe('what a restarted hub tells a stop whose late start came after the restart, a diagnostic never to merge', () => {
  it.each([
    { name: 'restart-before-start', o: { restartBeforeStart: true } },
    { name: 'restart-before-stop', o: { restartBeforeStop: true } },
    { name: 'no-restart', o: {} },
  ])('prints the ack, the reply, the claim and the record for $name', async ({ name, o }) => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt - 30n * MS, id: ulid(Number((prompt - 30n * MS) / MS)), source: 'startup' }), o);
    process.stdout.write(`DIAG ${JSON.stringify({ name, lines: stopped.lines, claim: stopped.claim, claims: stopped.claims, events: stopped.events })}\n`);
    expect(name.length).toBeGreaterThan(0);
  }, 60_000);
});
