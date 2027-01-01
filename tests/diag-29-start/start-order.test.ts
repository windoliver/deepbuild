import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '../../packages/hub/src/wire.js';
import { hookLine, recorded, reply, rows, send, session as sessionIn, withHub } from '../../packages/hub/test/hub.js';
import { idleAgent } from '../../packages/hub/test/stand-in.js';

const MS = 1_000_000n;

type Scene = { name: string; session: string; firstStart?: number; lateStart?: number; restartBeforeStop?: boolean };

async function play(scene: Scene): Promise<void> {
  const claude = idleAgent();
  await withHub(async (root, home, { restart }) => {
    const { work, transcript, payload } = sessionIn(home, scene.session);
    const prompt = BigInt(Date.now()) * MS;
    const hook = (event: string, extra: Record<string, unknown>, at: bigint, id = ulid(Number(at / MS))) => send(join(root, 'hub.sock'), hookLine(id, event, payload(event, extra), { ppid: claude.pid, seq: String(at) }));
    if (scene.firstStart !== undefined) {
      await hook('SessionStart', { source: 'startup' }, prompt + BigInt(scene.firstStart) * MS);
      await recorded(root, scene.session, 'session.start', 1);
    }
    writeFileSync(transcript, `${JSON.stringify({ type: 'user', promptId: 'p1', sessionId: scene.session, message: { role: 'user', content: 'Fix the header test.' }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' })}\n`, { flag: 'a' });
    await hook('UserPromptSubmit', { prompt: 'Fix the header test.', prompt_id: 'p1' }, prompt, ulid(Number(prompt / MS), '80'.repeat(10)));
    const edit = { tool_name: 'Edit', tool_input: { file_path: join(work, 'header.test.ts'), old_string: 'a', new_string: 'b' }, tool_use_id: 'toolu_1' };
    await hook('PreToolUse', edit, prompt + 30n * MS);
    await hook('PostToolUse', { ...edit, tool_response: { filePath: join(work, 'header.test.ts') } }, prompt + 60n * MS);
    await recorded(root, scene.session, 'tool.after', 1);
    if (scene.lateStart !== undefined) {
      await hook('SessionStart', { source: 'startup' }, prompt + BigInt(scene.lateStart) * MS);
      await recorded(root, scene.session, 'session.start', scene.firstStart === undefined ? 1 : 2);
    }
    if (scene.restartBeforeStop) await restart();
    const answer = await reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), 'Stop', payload('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' }), { ppid: claude.pid }));
    await recorded(root, scene.session, 'agent.stop', 1);
    const events = rows<{ log_pos: number; kind: string; seq: string | null; unverified: number; claim: number | null; did_work: number | null }>(root, "SELECT log_pos, kind, CAST(seq AS TEXT) AS seq, unverified, json_extract(data, '$.claim') AS claim, json_extract(data, '$.did_work') AS did_work FROM events WHERE session_id = ? ORDER BY log_pos", scene.session);
    const tasks = rows<{ n: number }>(root, "SELECT COUNT(*) AS n FROM events WHERE session_id = ? AND kind = 'task.created'", scene.session);
    process.stdout.write(`DIAG ${JSON.stringify({ scene: scene.name, stdout: answer.stdout.slice(0, 400), tasks: tasks[0]?.n, events })}\n`);
  });
}

describe('which scene gives the judged line on this machine', () => {
  it.each<Scene>([
    { name: 'no-start', session: '91fc3212-aaaa-4222-8333-444455556601' },
    { name: 'late-start-only', session: '91fc3212-aaaa-4222-8333-444455556602', lateStart: -30 },
    { name: 'start-first', session: '91fc3212-aaaa-4222-8333-444455556603', firstStart: -1000 },
    { name: 'start-first-then-late-start', session: '91fc3212-aaaa-4222-8333-444455556604', firstStart: -1000, lateStart: -30 },
    { name: 'start-first-then-late-start-restart', session: '91fc3212-aaaa-4222-8333-444455556605', firstStart: -1000, lateStart: -30, restartBeforeStop: true },
  ])('prints its reply, claim and record for $name', async (scene) => {
    await play(scene);
    expect(scene.name.length).toBeGreaterThan(0);
  }, 60_000);
});
