import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ulid } from '@deepbuild/record';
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

async function twoTasks(given: Partial<AskTasksOptions> = {}) {
  const ran: string[] = [];
  const host = await askTasks({ ask: ASK, budget: null }, null, { run: async (r) => { ran.push(r.claim); }, ...given });
  const { repo, tasks, session, now } = host;
  writeFileSync(join(dirname(repo), 'drafts.json'), JSON.stringify({ drafts: [handed(ASK, 'src/receipt.ts'), handed(OTHER, 'src/invoice.ts')] }));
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

async function deepClaim(host: Awaited<ReturnType<typeof twoTasks>>) {
  const id = ulid(host.now());
  const commit = git(host.repo, 'rev-parse', 'HEAD').trim();
  await host.record.append({ writer: `mcp:${host.session}`, actor: 'you', scope: 'you', session: host.session, agent: AGENT }, { v: 2, id, kind: 'claim.made', ts: host.now(), data: { task_ref: host.first, attempt: 1, commit, scope: 'session', predictions: [] } });
  return `claim:${id}`;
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
    const { claimed } = await stop({ task: second, earlier: [first] });
    await record.close();
    expect(claimed).toEqual([first, second]);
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

  it("a stop with no work since deep_claim doesn't judge that claim again once its checks began", async () => {
    const host = await twoTasks({ begins: () => false });
    const standing = await deepClaim(host);
    const { made, claimed } = await host.stop({ task: host.first, standing });
    await host.record.close();
    expect(claimed).not.toContain(host.first);
    expect(made).toContain(standing);
    expect(host.ran).not.toContain(standing);
  });
});
