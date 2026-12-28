import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { JsonValue } from '@deepbuild/contracts';
import { ulid, type Connection } from '@deepbuild/record';
import { askTasks } from './ask-tasks-host.js';

const A = 'make the receipt round its total';
const B = 'make the receipt list its taxes';
let drafts = '';
let close: () => Promise<void> = async () => undefined;
afterEach(async () => {
  const closing = close;
  close = async () => undefined;
  await closing();
  rmSync(dirname(drafts), { recursive: true, force: true });
});

const requirement = (text: string) => ({ id: 'R1', text, source_line: 'ask#L1', refuted_by: `a receipt where ${text} does not hold`, check: null, on_base: 'fails', asserts: [], depth: 'unit', oracle: 'code', near_misses: [] });

async function twoAsks() {
  drafts = join(mkdtempSync(join(tmpdir(), 'claim-touched-')), 'drafts.json');
  writeFileSync(drafts, JSON.stringify({ drafts: [
    { ask: A, requirements: [requirement('the total is rounded')], deliverables: ['src/total.ts'], budget: null },
    { ask: B, requirements: [requirement('the taxes are listed')], deliverables: ['src/taxes.ts'], budget: null },
  ] }));
  const host = await askTasks({ ask: A }, null, { drafts });
  const { repo, record, tasks, session, now } = host;
  close = () => record.close();
  mkdirSync(join(repo, 'src'), { recursive: true });
  const hook: Connection = { writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' };
  const a = `session:${session}#0`;
  const b = `session:${session}#1`;
  await tasks.opened({ session, agent: 'claude-code', cwd: repo, thread: 'thread-1', task_ref: a, text: A, prompt: 'p0', at: now() });
  await tasks.opened({ session, agent: 'claude-code', cwd: repo, thread: 'thread-1', task_ref: b, text: B, prompt: 'p1', at: now() });
  const after = async (data: Record<string, JsonValue>) => {
    const at = now();
    await record.append(hook, { v: 3, id: ulid(at), kind: 'tool.after', ts: at, seq: `${at}000000`, data: { paths: [], command: null, call: `call${at}`, outcome: 'ok', ...data } });
  };
  const edited = (path: string) => after({ kind: 'edit', paths: [path] });
  const ran = (command: string) => after({ kind: 'shell', command });
  const stopped = async (turn: number) => {
    const at = now();
    const id = ulid(at);
    await record.append(hook, { v: 5, id, kind: 'agent.stop', subject: `session:${session}`, ts: at, seq: `${at}000000`, data: { turn, did_work: true, claim: true, cause: 'unknown', usage: null, outcome: 'finished' } });
    return id;
  };
  const claimedOn = async (task: string) => ((await record.raw("SELECT id FROM events WHERE kind = 'claim.made' AND json_extract(data, '$.task_ref') = ?", [task])) as unknown[]).length;
  return { repo, tasks, session, a, b, edited, ran, stopped, claimedOn };
}

describe("a stop's claims on the asks its turn touched (#29)", () => {
  it("claims the ask whose deliverable its own turn edited, though a later turn's stop is in the record before the claim is made", async () => {
    const w = await twoAsks();
    await w.edited(join(w.repo, 'src/total.ts'));
    const first = await w.stopped(1);
    await w.edited(join(w.repo, 'src/taxes.ts'));
    await w.stopped(2);
    await w.tasks.claim(w.session, 'claude-code', w.repo, { task: w.b, stop: first });
    expect(await w.claimedOn(w.a), "turn 1 edited src/total.ts, the first ask's deliverable, so its stop claims that ask").toBe(1);
  });

  it('claims every open ask when its turn ran a shell command, whose files no event names', async () => {
    const w = await twoAsks();
    await w.ran("sed -i 's/round/floor/' src/total.ts");
    const stop = await w.stopped(1);
    await w.tasks.claim(w.session, 'claude-code', w.repo, { task: w.b, stop });
    expect(await w.claimedOn(w.a), 'a shell command may have changed the first ask\'s deliverable, so the stop claims that ask too').toBe(1);
    expect(await w.claimedOn(w.b), "the stop claims its own turn's ask").toBe(1);
  });

  it("claims the ask whose deliverable its turn edited when the session's folder is spelled through a link to it", async () => {
    const w = await twoAsks();
    const link = join(dirname(w.repo), 'repo-link');
    symlinkSync(w.repo, link);
    await w.edited(join(w.repo, 'src/total.ts'));
    const stop = await w.stopped(1);
    await w.tasks.claim(w.session, 'claude-code', link, { task: w.b, stop });
    expect(await w.claimedOn(w.a), "the edited file is the first ask's deliverable, whichever spelling of the folder names it").toBe(1);
  });

  it('makes no claim on an open ask its turn neither came from nor edited a file of', async () => {
    const w = await twoAsks();
    await w.edited(join(w.repo, 'src/taxes.ts'));
    const stop = await w.stopped(1);
    await w.tasks.claim(w.session, 'claude-code', w.repo, { task: w.b, stop });
    expect(await w.claimedOn(w.a), 'the turn touched only the second ask').toBe(0);
    expect(await w.claimedOn(w.b), "the stop claims its own turn's ask").toBe(1);
  });
});
