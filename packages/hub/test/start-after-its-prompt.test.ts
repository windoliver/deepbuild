import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { approveChecks } from './approve-checks.js';
import { hookLine, recorded, reply, rows, send, session as sessionIn, withHub } from './hub.js';
import { idleAgent } from './stand-in.js';

const SESSION = '91fc3212-1111-4222-8333-444455556666';
const MS = 1_000_000n;
const LOW = '00'.repeat(10);
const HIGH = 'ff'.repeat(10);

type Start = { at: bigint; id: string; source: 'startup' | 'clear' | 'resume' };
type Stopped = { stdout: string; claim: boolean | null; claims: number };

async function promptEditThenStart(start: (prompt: bigint) => Start, o: { restartBeforeStart?: boolean; restartBeforeStop?: boolean; afterStart?: 'edit' | 'read' } = {}): Promise<Stopped> {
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
    if (o.afterStart) {
      const after = o.afterStart === 'edit'
        ? { ...edit, tool_input: { ...edit.tool_input, old_string: 'b', new_string: 'c' }, tool_use_id: 'toolu_2' }
        : { tool_name: 'Read', tool_input: { file_path: join(work, 'header.test.ts') }, tool_use_id: 'toolu_2' };
      await hook('PreToolUse', after, s.at + 30n * MS);
      await hook('PostToolUse', { ...after, tool_response: { filePath: join(work, 'header.test.ts') } }, s.at + 60n * MS);
      expect(await recorded(root, SESSION, 'tool.after', 2), `the ${o.afterStart} after the start is in the record`).toBe(2);
    }
    if (o.restartBeforeStop) await restart();
    const answer = await reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), 'Stop', payload('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' }), { ppid: claude.pid }));
    expect(await recorded(root, SESSION, 'agent.stop', 1)).toBe(1);
    const [row] = rows<{ claim: number | null }>(root, "SELECT json_extract(data, '$.claim') AS claim FROM events WHERE kind = 'agent.stop' AND session_id = ?", SESSION);
    stopped = { stdout: answer.stdout, claim: row?.claim === null || row?.claim === undefined ? null : Boolean(row.claim), claims: await recorded(root, SESSION, 'claim.made', 1) };
  });
  return stopped!;
}

const JUDGED = /"systemMessage":"says done · next: DeepBuild · session\/[0-9a-f]{8}\/[0-9A-HJKMNP-TV-Z]{26}"/;

describe('a session whose start reaches the hub after its own prompt', () => {
  it('is judged at a stop after an edit when the start is stamped before the prompt: the start resets nothing, so the reply carries the line and the turn makes its claim', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt - 30n * MS, id: ulid(Number((prompt - 30n * MS) / MS)), source: 'startup' }));
    expect(stopped.stdout, 'a stop whose turn edited is judged, and its reply carries the line, never nothing').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);

  it('is judged at its stop across a hub restart when the start is stamped before the prompt: the counter read back from the record resets nothing either', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt - 30n * MS, id: ulid(Number((prompt - 30n * MS) / MS)), source: 'startup' }), { restartBeforeStop: true });
    expect(stopped.stdout, 'after the restart, a stop whose turn edited is still judged, and its reply carries the line').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);

  it('is judged at its stop when the hub restarted before the late start came in: the prompt read back from the record keeps its stamp, so the start resets nothing', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt - 30n * MS, id: ulid(Number((prompt - 30n * MS) / MS)), source: 'startup' }), { restartBeforeStart: true });
    expect(stopped.stdout, 'a start that reaches a restarted hub after its prompt still leaves the turn\'s edit to be judged').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);

  it('begins afresh across a hub restart when the start is stamped after the prompt and the edit: the stop with no work since reads no claim', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'clear' }), { restartBeforeStop: true });
    expect([stopped.claim, stopped.claims], 'read back after the restart, a stop right after a later start, with nothing done since, is no claim').toEqual([false, 0]);
  }, 60_000);

  it('begins afresh when the start is stamped after the prompt and the edit, as a /clear\'s: the stop with no work since reads no claim, as before', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'clear' }));
    expect([stopped.claim, stopped.claims], 'a stop right after a later start, with nothing done since, is no claim').toEqual([false, 0]);
  }, 60_000);

  it('orders a start stamped with the prompt\'s own stamp by ID: one whose ID sorts before the prompt\'s resets nothing, so the turn makes its claim', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt, id: ulid(Number(prompt / MS), LOW), source: 'startup' }));
    expect(stopped.stdout, 'the start sorts before the prompt by ID, so the stop after the edit is judged').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);

  it('orders a start stamped with the prompt\'s own stamp by ID: one whose ID sorts after the prompt\'s begins afresh, so the stop reads no claim', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt, id: ulid(Number(prompt / MS), HIGH), source: 'startup' }));
    expect([stopped.claim, stopped.claims], 'the start sorts after the prompt by ID, so the turn is a new one with no prompt since its start').toEqual([false, 0]);
  }, 60_000);
});

describe('a session that starts again after its prompt and its edit, with /clear or a resume, and then works before it stops', () => {
  it('is judged at the stop after a /clear and an edit: an edit since the start is work, so the reply carries the line and the turn makes its claim', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'clear' }), { afterStart: 'edit' });
    expect(stopped.stdout, 'a stop with an edit since the /clear is judged, and its reply carries the line, never nothing').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);

  it('is judged at the stop after a resume and an edit across a hub restart: the counter read back from the record holds the edit since the start', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'resume' }), { afterStart: 'edit', restartBeforeStop: true });
    expect(stopped.stdout, 'after the restart, a stop with an edit since the resume is judged, and its reply carries the line').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);

  it('reads no claim at the stop after a /clear and a read: the edit before the start is not the new turn\'s, and reads alone since a start are no claim', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'clear' }), { afterStart: 'read' });
    expect([stopped.claim, stopped.claims], 'a stop with only a read since the /clear, the edit having come before it, is no claim').toEqual([false, 0]);
  }, 60_000);

  it('reads no claim at the stop after a resume and a read across a hub restart: the counter read back from the record holds no edit since the start', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'resume' }), { afterStart: 'read', restartBeforeStop: true });
    expect([stopped.claim, stopped.claims], 'read back after the restart, a stop with only a read since the resume is no claim').toEqual([false, 0]);
  }, 60_000);
});
