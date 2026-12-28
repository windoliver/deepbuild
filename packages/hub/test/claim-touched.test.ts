import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '@deepbuild/record';
import { StopJudging, type StopJudgingOptions } from '../src/stop-judging.js';
import type { Live } from '../src/session-types.js';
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

async function deepClaim(host: Awaited<ReturnType<typeof twoTasks>>, task_ref = host.first) {
  const id = ulid(host.now());
  const commit = git(host.repo, 'rev-parse', 'HEAD').trim();
  await host.record.append({ writer: `mcp:${host.session}`, actor: 'you', scope: 'you', session: host.session, agent: AGENT }, { v: 2, id, kind: 'claim.made', ts: host.now(), data: { task_ref, attempt: 1, commit, scope: 'session', predictions: [] } });
  await host.tasks.remember(host.session, host.repo, task_ref, `claim:${id}`);
  return `claim:${id}`;
}

const endedTurn = (repo: string, task: string, claim: string): Live => ({
  agent: AGENT, cwd: repo, state: 'finished', last: 0, calls: new Map(), wakeups: [], crons: new Map(), background: new Map(), looping: false,
  turn: 1, turnTask: task, judged: true, claim, claimTurn: 1, workedSinceClaim: false,
});
function stopsOf(host: Awaited<ReturnType<typeof twoTasks>>, live: Live, lanes = new Map<string, unknown>()) {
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

  it('a claim made once a watch ends claims the task of every stop it stands for', async () => {
    const { first, second, stop, record } = await twoTasks();
    await stop({ task: first });
    const { claimed } = await stop({ task: second, earlier: [{ task: first, standing: undefined, early: true }] });
    await record.close();
    expect(claimed).toEqual([first, second]);
  });

  it('a stop after a watch ends claims the task of every stop the watch held, however many', async () => {
    const host = await twoTasks();
    await host.stop({ task: host.first });
    const pos = await newestPos(host);
    const live: Live = { ...endedTurn(host.repo, host.first, ''), claim: undefined, state: 'working' };
    const atStop = stopsOf(host, live);
    atStop(host.first, true);
    atStop(host.second, true);
    atStop(host.second, false);
    await live.claiming;
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made, `the first watched stop's turn came from ${host.first}`).toEqual([host.first, host.second]);
  });

  it("when a watch ends, deep_claim's claim from an earlier held stop with no work since is judged as itself, and its task gets no second claim", async () => {
    const host = await twoTasks();
    const standing = await deepClaim(host);
    const pos = await newestPos(host);
    const live: Live = { ...endedTurn(host.repo, host.first, standing), state: 'working' };
    const atStop = stopsOf(host, live);
    atStop(host.first, true);
    live.turn = 2;
    atStop(host.second, true);
    await live.deferred!.claim();
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made, `no claim.made on ${host.first} beside deep_claim's`).not.toContain(host.first);
    expect(host.ran.filter((c) => c === standing), "deep_claim's claim is judged once").toHaveLength(1);
  });

  it("when a watch ends, an earlier held stop's deep_claim whose checks already began doesn't stand for a later held stop that touched its task", async () => {
    let began = '';
    const host = await twoTasks({ begins: (claim) => claim !== began });
    began = await deepClaim(host);
    const pos = await newestPos(host);
    const live: Live = { ...endedTurn(host.repo, host.first, began), state: 'working' };
    const atStop = stopsOf(host, live);
    atStop(host.first, true);
    live.turn = 2;
    write(host.repo, 'src/receipt.ts', 'two\n');
    atStop(host.first, true);
    await live.deferred!.claim();
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made.filter((t) => t === host.first), `the second held stop's turn came from ${host.first} and changed src/receipt.ts after ${began} began`).toHaveLength(1);
  });

  it("when a watch ends, each held stop's deep_claim on one task is judged as itself, and the task gets no new claim", async () => {
    const host = await twoTasks();
    const older = await deepClaim(host);
    const live: Live = { ...endedTurn(host.repo, host.first, older), state: 'working' };
    const atStop = stopsOf(host, live);
    atStop(host.first, true);
    const newer = await deepClaim(host);
    const pos = await newestPos(host);
    Object.assign(live, { turn: 2, claim: newer, claimTurn: 2 });
    atStop(host.first, true);
    await live.deferred!.claim();
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made, `no claim.made on ${host.first} beside the two deep_claims`).not.toContain(host.first);
    expect(host.ran.filter((c) => c === older), `${older} is judged once`).toHaveLength(1);
    expect(host.ran.filter((c) => c === newer), `${newer} is judged once`).toHaveLength(1);
  });

  it('when a watch ends, a task whose definition has not locked gets no new early claim beside the deep_claim of the newest held stop on it, already judged', async () => {
    const host = await twoTasks();
    const unlocked = `session:${host.session}#2`;
    const text = 'make the footer show the year';
    await host.tasks.opened({ session: host.session, agent: AGENT, cwd: host.repo, thread: 'thread-1', task_ref: unlocked, text, prompt: text, at: host.now() });
    const live: Live = { ...endedTurn(host.repo, unlocked, ''), claim: undefined, state: 'working' };
    const lanes = new Map<string, unknown>();
    const atStop = stopsOf(host, live, lanes);
    atStop(unlocked, true);
    const judged = await deepClaim(host, unlocked);
    lanes.set(judged, Promise.resolve());
    const pos = await newestPos(host);
    Object.assign(live, { turn: 2, claim: judged, claimTurn: 2 });
    atStop(unlocked, true);
    await live.deferred!.claim();
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made, `${judged} is ${unlocked}'s claim`).not.toContain(unlocked);
  });

  it('when a watch ends, a task whose definition has not locked gets its early claim from the earlier held stop its turn came from', async () => {
    const host = await twoTasks();
    const unlocked = `session:${host.session}#2`;
    const text = 'make the footer show the year';
    await host.tasks.opened({ session: host.session, agent: AGENT, cwd: host.repo, thread: 'thread-1', task_ref: unlocked, text, prompt: text, at: host.now() });
    await host.stop({ task: host.first });
    const pos = await newestPos(host);
    const live: Live = { ...endedTurn(host.repo, unlocked, ''), claim: undefined, state: 'working' };
    const atStop = stopsOf(host, live);
    atStop(unlocked, true);
    live.turn = 2;
    atStop(host.first, true);
    await live.deferred!.claim();
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made, `the first held stop's turn came from ${unlocked}`).toContain(unlocked);
    expect(made.filter((t) => t === unlocked), 'one early claim').toHaveLength(1);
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

  it("a stop with no work since deep_claim judges that claim and makes no second one on its task", async () => {
    const host = await twoTasks();
    const standing = await deepClaim(host);
    const { made, claimed } = await host.stop({ task: host.first, standing });
    await host.record.close();
    expect(claimed, `no claim.made on ${host.first} beside deep_claim's`).not.toContain(host.first);
    expect(made, "the stop's claims include deep_claim's").toContain(standing);
    expect(host.ran.filter((c) => c === standing), "deep_claim's claim is judged once").toHaveLength(1);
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

  it('a turn that ends with no stop to reply to, after deep_claim with no work since, judges that claim and makes no second one', async () => {
    const host = await twoTasks();
    const standing = await deepClaim(host);
    const pos = Number(((await host.record.raw('SELECT MAX(log_pos) AS pos FROM events')) as { pos: number }[])[0]!.pos);
    await judgingOf(host, endedTurn(host.repo, host.first, standing)).judgeEnded(host.session);
    const made = (await host.record.raw("SELECT json_extract(data, '$.task_ref') AS task FROM events WHERE kind = 'claim.made' AND log_pos > ?", [pos])) as { task: string }[];
    await host.record.close();
    expect(made.map((m) => m.task), `no claim.made on ${host.first} beside deep_claim's`).not.toContain(host.first);
    expect(host.ran.filter((c) => c === standing), "deep_claim's claim is judged once").toHaveLength(1);
  });

  it("a stop with no work since deep_claim doesn't judge that claim again once its checks began", async () => {
    const host = await twoTasks({ begins: () => false });
    const standing = await deepClaim(host);
    const { made, claimed } = await host.stop({ task: host.first, standing });
    await host.record.close();
    expect(claimed).not.toContain(host.first);
    expect(made).toContain(standing);
    expect(host.ran).not.toContain(standing);
  });

  it("a deep_claim no stop judges, after a turn from another task changed a file its task's definition names, leaves its task claimed at the stop", async () => {
    const host = await twoTasks();
    await host.stop({ task: host.first });
    write(host.repo, 'src/receipt.ts', 'two\n');
    await deepClaim(host);
    const standing = await deepClaim(host, host.second);
    const { claimed } = await host.stop({ task: host.second, standing });
    await host.record.close();
    expect(claimed, `src/receipt.ts, which ${host.first}'s definition names, changed in a turn from ${host.second}`).toContain(host.first);
  });

  it('a deep_claim with work after it, in a turn from another task, leaves its task claimed at the stop', async () => {
    const host = await twoTasks();
    await host.stop({ task: host.first });
    await deepClaim(host);
    const { claimed } = await host.stop({ task: host.second });
    await host.record.close();
    expect(claimed, `the turn worked after deep_claim on ${host.first}`).toContain(host.first);
  });

  it("a stop with no work since deep_claim makes a new claim on its task when a file its definition names changed after that claim's checks began", async () => {
    let began = '';
    const host = await twoTasks({ begins: (claim) => claim !== began });
    await host.stop({ task: host.first });
    const standing = await deepClaim(host);
    await host.tasks.judgeMade(host.session, AGENT, host.repo, host.first, standing);
    began = standing;
    write(host.repo, 'src/receipt.ts', 'two\n');
    const { claimed } = await host.stop({ task: host.first, standing });
    await host.record.close();
    expect(claimed, `src/receipt.ts changed after ${standing}'s checks began`).toEqual([host.first]);
  });

  it("a stop with no work since deep_claim makes no second claim on its task when a file its definition names changed before that claim's checks began", async () => {
    const host = await twoTasks();
    await host.stop({ task: host.first });
    const standing = await deepClaim(host);
    write(host.repo, 'src/receipt.ts', 'two\n');
    const { claimed } = await host.stop({ task: host.first, standing });
    await host.record.close();
    expect(claimed, `${standing}'s checks begin at this stop, on src/receipt.ts as it is now`).toEqual([]);
  });

  it("a stop from another task judges deep_claim's claim on a workspace task whose newest verdict passed", async () => {
    let folder = '';
    const spaces = { land: async () => undefined, fill: async () => undefined, pin: async () => undefined, keep: async () => false, claimState: async () => undefined, folderOf: (task: string) => (task.endsWith('#0') ? folder : undefined) };
    const host = await twoTasks({ spaces });
    folder = host.repo;
    const [passed] = (await host.stop({ task: host.first })).made;
    const commit = git(host.repo, 'rev-parse', 'HEAD').trim();
    await host.record.append({ writer: 'core', actor: 'you', scope: 'you', session: host.session, agent: AGENT }, { v: 1, id: ulid(host.now()), kind: 'verdict.made', ts: host.now(), data: {
      outcome: 'PASS', verdict: `verdict:${ulid(host.now())}`, claim: passed!, reasons: [], requirements: [], smallest: null, points_to: null, commit,
      key: { commit, doc_revisions: [], check_digests: [], state_digests: [], environment: 'node/darwin', tools: [] },
    } });
    const standing = await deepClaim(host);
    await host.stop({ task: host.second, standing });
    await host.record.close();
    expect(host.ran.filter((c) => c === standing), `${standing} stands for the turn on ${host.first}`).toHaveLength(1);
  });

  it("when a watch ends, a later held stop from a task's prompt with no deep_claim of its own gets that task one new claim beside an earlier held stop's deep_claim, judged as itself", async () => {
    const host = await twoTasks();
    await host.stop({ task: host.first });
    const standing = await deepClaim(host);
    const pos = await newestPos(host);
    const live: Live = { ...endedTurn(host.repo, host.first, standing), state: 'working' };
    const atStop = stopsOf(host, live);
    atStop(host.first, true);
    live.turn = 2;
    atStop(host.first, true);
    await live.deferred!.claim();
    const made = await claimedAfter(host, pos);
    await host.record.close();
    expect(made.filter((t) => t === host.first), `the newest held stop on ${host.first} came from its prompt and made no deep_claim`).toHaveLength(1);
    expect(host.ran.filter((c) => c === standing), `${standing} is judged once`).toHaveLength(1);
  });
});
