import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid, type Connection } from '@deepbuild/record';
import type { Live } from '../src/session-types.js';
import { claimAtStop } from '../src/stop-claim.js';
import type { HookMeta } from '../src/wire.js';
import { ASK, askTasks } from './ask-tasks-host.js';

const AGENT = 'claude-code';
const FILE = 'src/receipt.ts';

async function claimedAfterTwoStops(between: 'edit' | 'read') {
  const wentOn: (() => Promise<boolean>)[] = [];
  const host = await askTasks({ ask: ASK, budget: null }, null, { run: async (r) => { if (r.wentOn) wentOn.push(r.wentOn); } });
  const { repo, tasks, session, now, record } = host;
  writeFileSync(join(dirname(repo), 'drafts.json'), JSON.stringify({ drafts: [{ ask: ASK, budget: null, deliverables: [FILE], requirements: [{ id: 'R1', text: `${ASK}: it shows`, source_line: 'ask', refuted_by: 'x', check: null, depth: 'unit', oracle: 'code' }] }] }));
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, FILE), 'one\n');
  const task = `session:${session}#0`;
  await tasks.opened({ session, agent: AGENT, cwd: repo, thread: 'thread-1', task_ref: task, text: ASK, prompt: ASK, at: now() });
  const hook: Connection = { writer: 'hook', actor: 'you', scope: 'you', session, agent: AGENT };
  const stopped = async (turn: number) => {
    const id = ulid(now());
    await record.append(hook, { v: 1, id, kind: 'agent.stop', subject: `session:${session}`, ts: now(), seq: `${now()}000000`, data: { turn, did_work: true } });
    return id;
  };
  const first = await stopped(1);
  await record.append(hook, { v: 1, id: ulid(now()), kind: 'tool.before', ts: now(), seq: `${now()}000000`, data: { kind: between, paths: [FILE], command: null } });
  await stopped(2);
  const live: Live = { agent: AGENT, cwd: repo, state: 'finished', last: 0, calls: new Map(), wakeups: [], crons: new Map(), background: new Map(), looping: false, turn: 1, turnTask: task, judged: true };
  claimAtStop({ meta: { session, agent: AGENT, cwd: repo, id: first } as HookMeta, live, settled: Promise.resolve(), watched: false, judging: { lanes: new Map(), turnTaskOf: async () => task }, tasks });
  await live.claiming;
  const read = await Promise.all(wentOn.map((w) => w()));
  await record.close();
  return read;
}

describe('a stop\'s claim reads the turns after its own stop, whatever stop the record holds last', () => {
  it('reads an edit after the stop as going on when the next turn\'s stop is already in the record', async () => {
    expect(await claimedAfterTwoStops('edit'), 'the claim at the first stop sees the edit of the turn after it').toEqual([true]);
  });

  it('reads a turn that only read after the stop as no going on', async () => {
    expect(await claimedAfterTwoStops('read'), 'a read after the first stop leaves its claim to be judged').toEqual([false]);
  });
});
