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

type Start = { at: bigint; id: string; source: 'startup' | 'clear' | 'compact' | 'fork' | undefined };
type Stopped = { stdout: string; claim: boolean | null; claims: number; source: unknown };

async function promptEditThenStart(start: (prompt: bigint) => Start, o: { restartBeforeStart?: boolean; restartBeforeStop?: boolean; startBeforeEdit?: boolean; stopBeforeStart?: boolean } = {}): Promise<Stopped> {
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
    const started = async () => {
      const s = start(prompt);
      await hook('SessionStart', s.source === undefined ? {} : { source: s.source }, s.at, s.id);
      expect(await recorded(root, SESSION, 'session.start', 1), 'the start is in the record after its prompt').toBe(1);
    };
    const stop = () => reply(join(root, 'hub.sock'), hookLine(ulid(Date.now()), 'Stop', payload('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' }), { ppid: claude.pid }));
    if (o.startBeforeEdit) await started();
    const edit = { tool_name: 'Edit', tool_input: { file_path: join(work, 'header.test.ts'), old_string: 'a', new_string: 'b' }, tool_use_id: 'toolu_1' };
    await hook('PreToolUse', edit, prompt + 30n * MS);
    await hook('PostToolUse', { ...edit, tool_response: { filePath: join(work, 'header.test.ts') } }, prompt + 60n * MS);
    expect(await recorded(root, SESSION, 'tool.after', 1)).toBe(1);
    if (o.stopBeforeStart) {
      await stop();
      expect(await recorded(root, SESSION, 'agent.stop', 1), 'the turn\'s own stop is in the record before the start').toBe(1);
    }
    if (o.restartBeforeStart) await restart();
    if (!o.startBeforeEdit) await started();
    if (o.restartBeforeStop) await restart();
    const answer = await stop();
    const stops = o.stopBeforeStart ? 2 : 1;
    expect(await recorded(root, SESSION, 'agent.stop', stops)).toBe(stops);
    const [row] = rows<{ claim: number | null }>(root, "SELECT json_extract(data, '$.claim') AS claim FROM events WHERE kind = 'agent.stop' AND session_id = ? ORDER BY log_pos DESC LIMIT 1", SESSION);
    const [begun] = rows<{ source: unknown }>(root, "SELECT json_extract(data, '$.source') AS source FROM events WHERE kind = 'session.start' AND session_id = ?", SESSION);
    stopped = { stdout: answer.stdout, claim: row?.claim === null || row?.claim === undefined ? null : Boolean(row.claim), claims: await recorded(root, SESSION, 'claim.made', 1), source: begun?.source };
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

describe('a session that compacts in the middle of a turn, after its prompt', () => {
  it('is judged at the stop after the compaction: the turn the prompt began did work, and a compaction is no startup or /clear', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'compact' }));
    expect(stopped.stdout, 'the stop after a compaction in a turn with an edit is judged, and its reply carries the line, never nothing').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);

  it('is judged at the stop after the compaction across a hub restart: the counter read back from the record keeps the edit from before it', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'compact' }), { restartBeforeStop: true });
    expect(stopped.stdout, 'after the restart, the stop after the compaction is still judged, and its reply carries the line').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);

  it('is judged at the stop when the compaction comes before the turn\'s first tool call: the edit after it is the turn\'s work', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 10n * MS, id: ulid(Number((prompt + 10n * MS) / MS)), source: 'compact' }), { startBeforeEdit: true });
    expect(stopped.stdout, 'a compaction right after the prompt leaves the turn to be judged at its stop').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);

  it('is judged at the stop when the compaction comes before the turn\'s first tool call, across a hub restart', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 10n * MS, id: ulid(Number((prompt + 10n * MS) / MS)), source: 'compact' }), { startBeforeEdit: true, restartBeforeStop: true });
    expect(stopped.stdout, 'after the restart, the turn a compaction came into right after its prompt is still judged').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);
});

describe('a session whose hub restarts in the middle of a turn, before the turn compacts', () => {
  it('is judged at the stop after the compaction: the turn read back from the record is still under way, so its compaction is no start', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'compact' }), { restartBeforeStart: true });
    expect(stopped.stdout, 'a compaction that reaches a restarted hub inside the turn leaves the turn\'s edit to be judged, and the reply carries the line').toMatch(JUDGED);
    expect([stopped.claim, stopped.claims], 'the stop reads as a claim and the turn\'s claim is made').toEqual([true, 1]);
  }, 60_000);
});

describe('a session that compacts between turns, after its turn\'s stop', () => {
  it('begins afresh, as before: the stop after the compaction, with nothing done since, is no claim, is not judged and is not sent back', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'compact' }), { stopBeforeStart: true });
    expect([stopped.claim, stopped.claims], 'the stop after the compaction is no claim, and only the turn\'s own stop made one').toEqual([false, 1]);
    expect(stopped.stdout, 'the stop after the compaction carries no line and no send-back').not.toMatch(/says done|"decision":"block"/);
  }, 60_000);

  it('begins afresh across a hub restart too: the counter read back from the record takes the compaction after the stop as the start', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'compact' }), { stopBeforeStart: true, restartBeforeStop: true });
    expect([stopped.claim, stopped.claims], 'read back after the restart, the stop after the compaction is no claim').toEqual([false, 1]);
    expect(stopped.stdout, 'after the restart, the stop after the compaction carries no line and no send-back').not.toMatch(/says done|"decision":"block"/);
  }, 60_000);
});

describe('a start\'s source as the record keeps it', () => {
  it('keeps the source its agent named: a compaction is recorded as one, so a restarted hub reads it as the live one did', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'compact' }), { restartBeforeStop: true });
    expect(stopped.source, 'the start in the record names its source').toBe('compact');
  }, 60_000);

  it('reads a start with no source, as one recorded before starts kept theirs, as today across a hub restart: the stop after it with no work since reads no claim', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: undefined }), { restartBeforeStop: true });
    expect(stopped.source, 'a start whose agent named no source is recorded with none').toBeNull();
    expect([stopped.claim, stopped.claims], 'a start with no source is never read as a compaction: read back after the restart, the stop right after it with nothing done since is no claim').toEqual([false, 0]);
  }, 60_000);

  it('records no source for one outside the four it knows, never a guess, and reads that start as today: the stop after it with no work since reads no claim', async () => {
    const stopped = await promptEditThenStart((prompt) => ({ at: prompt + 90n * MS, id: ulid(Number((prompt + 90n * MS) / MS)), source: 'fork' }));
    expect(stopped.source, 'a source outside startup, resume, clear and compact is recorded as none').toBeNull();
    expect([stopped.claim, stopped.claims], 'a start with an unknown source is never read as a compaction: the stop right after it with nothing done since is no claim').toEqual([false, 0]);
  }, 60_000);
});
