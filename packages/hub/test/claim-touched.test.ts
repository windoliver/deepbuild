import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '@deepbuild/record';
import { StopJudging, type StopJudgingOptions } from '../src/stop-judging.js';
import type { Live } from '../src/session-types.js';
import type { StopJudgingPort } from '../src/hub-ports.js';
import { claimAtStop } from '../src/stop-claim.js';
import type { HookMeta } from '../src/wire.js';
import { ASK, askTasks, git, type AskTasksOptions } from './ask-tasks-host.js';

const OTHER = 'make the invoice show the tax line';
const AGENT = 'claude-code';

const handed = (ask: string, deliverable: string) => ({
  ask, budget: null, deliverables: [deliverable],
  requirements: [{ id: 'R1', text: `${ask}: it shows`, source_line: 'ask', refuted_by: 'x', check: null, depth: 'unit', oracle: 'code' }],
});
const write = (repo: string, file: string, text: string) => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text);
};

async function twoTasks(given: Partial<AskTasksOptions> = {}, deliverable = 'src/invoice.ts') {
  const ran: string[] = [];
  const host = await askTasks({ ask: ASK, budget: null }, null, { run: async (r) => { ran.push(r.claim); }, ...given });
  const { repo, tasks, session, now } = host;
  writeFileSync(join(dirname(repo), 'drafts.json'), JSON.stringify({ drafts: [handed(ASK, 'src/receipt.ts'), handed(OTHER, deliverable)] }));
  for (const file of ['src/receipt.ts', 'src/invoice.ts', 'src/notes.ts']) write(repo, file, 'one\n');
  const first = `session:${session}#0`;
  const second = `session:${session}#1`;
  await tasks.opened({ session, agent: AGENT, cwd: repo, thread: 'thread-1', task_ref: first, text: ASK, prompt: ASK, at: now() });
  await tasks.opened({ session, agent: AGENT, cwd: repo, thread: 'thread-1', task_ref: second, text: OTHER, prompt: OTHER, at: now() });
  const claimedSince = async (pos: number) => ((await host.record.raw("SELECT json_extract(data, '$.task_ref') AS task FROM events WHERE kind = 'claim.made' AND log_pos > ? ORDER BY log_pos", [pos])) as { task: string }[]).map((r) => r.task);
  const newest = async () => Number(((await host.record.raw('SELECT COALESCE(MAX(log_pos), 0) AS pos FROM events')) as { pos: number }[])[0]!.pos);
  const stop = async (o: Parameters<typeof tasks.claim>[3]) => {
    const pos = await newest();
    const made = await tasks.claim(session, AGENT, repo, o);
    return { made, claimed: await claimedSince(pos) };
  };
  return { ...host, ran, first, second, stop };
}

const endedTurn = (repo: string, task: string): Live => ({
  agent: AGENT, cwd: repo, state: 'finished', last: 0, calls: new Map(), wakeups: [], crons: new Map(), background: new Map(), looping: false,
  turn: 1, turnTask: task, judged: true,
});
function stopsOf(host: Awaited<ReturnType<typeof twoTasks>>, live: Live, lanes: StopJudgingPort['lanes'] = new Map()) {
  const judging = { lanes, turnTaskOf: async (_session: string, l: Live) => l.turnTask! };
  return (turnTask: string, watched: boolean) => {
    live.turnTask = turnTask;
    claimAtStop({ meta: { session: host.session, agent: AGENT, cwd: host.repo, id: ulid(host.now()) } as HookMeta, live, settled: Promise.resolve(), watched, judging, tasks: host.tasks });
  };
}
const newestPos = async (host: Awaited<ReturnType<typeof twoTasks>>) => Number(((await host.record.raw('SELECT MAX(log_pos) AS pos FROM events')) as { pos: number }[])[0]!.pos);
const claimedAfter = async (host: Awaited<ReturnType<typeof twoTasks>>, pos: number) => ((await host.record.raw("SELECT json_extract(data, '$.task_ref') AS task FROM events WHERE kind = 'claim.made' AND log_pos > ? ORDER BY log_pos", [pos])) as { task: string }[]).map((m) => m.task);
function judgingOf(host: Awaited<ReturnType<typeof twoTasks>>, live: Live) {
  const lives = new Map([[host.session, live]]);
  return new StopJudging({
    settings: {}, state: () => ({ live: lives, sessions: new Map() }), schedule: { queue: <T>(job: () => Promise<T>) => job() },
    services: { record: host.record, now: host.now, tasks: host.tasks, gate: { turnEnded: async () => undefined, standing: () => [] } },
  } as unknown as StopJudgingOptions);
}

describe('which open tasks a stop claims', () => {
  it("a stop claims the task its turn came from, and no other task whose definition's files are unchanged since its last claim", async () => {
    const { first, second, stop, repo, record } = await twoTasks();
    expect((await stop({ task: first })).claimed, 'the first stop claims both tasks').toEqual([first, second]);
    write(repo, 'src/notes.ts', 'two\n');
    const { claimed } = await stop({ task: first });
    await record.close();
    expect(claimed, `the turn came from ${first} and changed no file ${second}'s definition names`).toEqual([first]);
  });

  it("a stop claims a task its turn didn't come from once a file its definition names changed since that task's last claim", async () => {
    const { first, second, stop, repo, record } = await twoTasks();
    await stop({ task: first });
    write(repo, 'src/invoice.ts', 'two\n');
    const changed = await stop({ task: first });
    const again = await stop({ task: first });
    await record.close();
    expect(changed.claimed, `src/invoice.ts, which ${second}'s definition names, changed`).toEqual([first, second]);
    expect(again.claimed, 'nothing changed since that claim').toEqual([first]);
  });

  it("a task naming a file that is still missing isn't claimed by another task's stop, and deleting a file it names claims it", async () => {
    const { first, second, stop, repo, record } = await twoTasks({}, 'src/missing.ts');
    await stop({ task: first });
    write(repo, 'src/notes.ts', 'two\n');
    const missing = await stop({ task: first });
    rmSync(join(repo, 'src/receipt.ts'));
    const deleted = await stop({ task: second });
    write(repo, 'src/missing.ts', 'one\n');
    const created = await stop({ task: first });
    await record.close();
    expect(missing.claimed, `src/missing.ts was missing at ${second}'s last claim and still is`).toEqual([first]);
    expect(deleted.claimed, `src/receipt.ts, which ${first}'s definition names, was deleted`).toEqual([first, second]);
    expect(created.claimed, `src/missing.ts, which ${second}'s definition names, was created`).toEqual([first, second]);
  });

  it("a turn that ends with no stop to reply to claims the task its turn came from, and no other task whose definition's files are unchanged since its last claim", async () => {
    const host = await twoTasks();
    await host.stop({ task: host.first });
    const pos = await newestPos(host);
    const live = endedTurn(host.repo, host.second);
    await judgingOf(host, live).judgeEnded(host.session);
    await live.claiming;
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made, `the turn came from ${host.second} and changed no file ${host.first}'s definition names`).toEqual([host.second]);
  });

  it('a claim made once a watch ends claims the task of every stop it stands for', async () => {
    const { first, second, stop, record } = await twoTasks();
    await stop({ task: first });
    const { claimed } = await stop({ task: second, earlier: [first] });
    await record.close();
    expect(claimed).toEqual([first, second]);
  });

  it('a stop after a watch ends claims the task of every stop the watch held, however many', async () => {
    const host = await twoTasks();
    await host.stop({ task: host.first });
    const pos = await newestPos(host);
    const live: Live = { ...endedTurn(host.repo, host.first), state: 'working' };
    const atStop = stopsOf(host, live);
    atStop(host.first, true);
    atStop(host.second, true);
    atStop(host.second, false);
    await live.claiming;
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made, `the first watched stop's turn came from ${host.first}`).toEqual([host.first, host.second]);
  });

  it("a read error on a file a task's definition names, at this claim and the last, claims that task", async () => {
    let failing = false;
    const read = async (cwd: string, path: string) => {
      if (failing && path === 'src/invoice.ts') throw Error('the host did not answer');
      return new Uint8Array(await readFile(join(cwd, path)));
    };
    const host = await twoTasks({ far: () => ({ head: async (cwd) => ({ sha: git(cwd, 'rev-parse', 'HEAD').trim(), branch: 'main' }), bytes: read }) });
    failing = true;
    await host.stop({ task: host.first });
    const { claimed } = await host.stop({ task: host.first });
    await host.record.close();
    expect(claimed, 'src/invoice.ts could not be read, so nothing shows it unchanged').toEqual([host.first, host.second]);
  });

  it('a turn that ends with no stop to reply to makes no early claim on the task its turn came from when that task has no locked definition', async () => {
    const host = await twoTasks();
    const unlocked = `session:${host.session}#2`;
    const text = 'make the footer show the year';
    await host.tasks.opened({ session: host.session, agent: AGENT, cwd: host.repo, thread: 'thread-1', task_ref: unlocked, text, prompt: text, at: host.now() });
    const pos = await newestPos(host);
    const live = endedTurn(host.repo, unlocked);
    await judgingOf(host, live).judgeEnded(host.session);
    await live.claiming;
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made, `the turn's end is no stop, so ${unlocked} gets no early claim from it`).not.toContain(unlocked);
  });
});
